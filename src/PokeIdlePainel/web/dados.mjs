// Dados da tela de Hunt: o catálogo e as regras vêm dos módulos do próprio jogo (seguem as atualizações dele)
// e o estado de cada conta vem das mensagens que o jogo mandou para ela. Só leitura.
import { estadoNovo, produtos } from './automatico.mjs';
import { amplificar, hpDeCombate, simularHunt, statsDoSelvagem } from './calculo.mjs';

const MS_MEDIDA = 10 * 60_000;
const MS_MEDIDA_MINIMA = 2 * 60_000;

/** Baixa os módulos e o catálogo de espécies do jogo. */
export async function carregarJogo() {
  const [analise, delta, tipo, recarga, tm, outland, ajustes, planilhas, herdar, especiais, megas, nota, mistico, variantes,
    vendaNpc, ajusteItem] =
    await Promise.all([
      '/hunt-analyser.mjs', '/shared/estado-delta.mjs', '/shared/tipo-efetividade.mjs', '/shared/cooldown-golpes.mjs',
      '/shared/tm-elemental.mjs', '/shared/outland.mjs', '/shared/ajustes-especie-espelho.mjs',
      '/shared/golpes-planilhas.mjs', '/shared/herdar-base-outland.mjs', '/shared/golpes-especiais.mjs',
      '/shared/megas.mjs', '/shared/nota-pokemon.mjs', '/shared/mistico.mjs', '/shared/formas.mjs',
      '/shared/venda-npc-item.mjs', '/shared/ajuste-item-espelho.mjs',
    ].map((m) => import(m)));

  // Só o catálogo principal é obrigatório; o jogo também segue sem os complementos.
  const json = async (nome, obrigatorio = false) => {
    const r = await fetch(`/assets/${nome}.json`, { cache: 'no-cache' }).catch(() => null);
    if (r?.ok) return r.json();
    if (obrigatorio) throw new Error(`não consegui baixar ${nome}.json`);
    return null;
  };
  const [base, novos, outlandNovos, formas, correcoes, mapa, itens] = await Promise.all([
    json('creatures', true), json('creatures-novos'), json('creatures-outland-novos'), json('creatures-formas'),
    json('creatures-audit-overrides'), json('world/map-markers'), json('items'),
  ]);

  // Mesma ordem de ajustes que o jogo aplica ao carregar o catálogo.
  const lista = [base, novos, outlandNovos, formas].flatMap((c) => c?.creatures ?? [])
    .filter((c) => !outland.isEspelhoFantasmaPokeId(c.pokeId));
  outland.aplicarRemapOutlandLista(lista);
  for (const o of correcoes?.overrides ?? []) {
    const c = lista.find((x) => x.pokeId === o.pokeId);
    if (!c) continue;
    for (const k of ['baseHp', 'baseAtk', 'baseDef', 'baseSpAtk', 'baseSpDef', 'baseSpeed']) {
      if (typeof o[k] === 'number') c[k] = o[k];
    }
    if (Array.isArray(o.attacks)) c.attacks = o.attacks.map((a) => ({ ...a }));
  }
  const porId = (id) => lista.filter((c) => c.pokeId === id);
  ajustes.aplicarAjustesTipos(porId);
  planilhas.aplicarGolpesDasPlanilhas(porId);
  herdar.herdarBaseOutland(lista);
  for (const c of lista) especiais.injetarGolpesEspeciais(c);
  lista.push(...megas.criarEspeciesMega(lista));

  return {
    analise, delta, tipo, recarga, tm,
    itens: (itens?.items ?? []).filter((i) => !vendaNpc.itemMortoDoJogo(i)).map(ajusteItem.ajustarItemEspelho),
    especies: new Map(lista.map((c) => [c.pokeId, c])),
    areaNoMapa: new Map((mapa?.hunts ?? []).map((m) => [m.slug, m.area])),
    semDex: (id) => megas.isMegaPokeId(id) || variantes.isFormaPokeId(id),
    multLendario: (id) => (mistico.ehLendarioOuMitico(id) ? nota.MULT_LENDARIO_STATS : 1),
  };
}

// As abas do mapa do jogo: parte do mapa, números da Pokédex e nível em que a região abre.
const REGIOES = [
  { id: 'kanto', nome: 'Kanto', area: 'kanto', dex: [1, 151], nivel: 1 },
  { id: 'johto', nome: 'Johto', area: 'kanto', dex: [152, 251], nivel: 200 },
  { id: 'hoenn', nome: 'Hoenn', area: 'orre', dex: [252, 386], nivel: 500 },
  { id: 'sinnoh', nome: 'Sinnoh', area: 'orre', dex: [387, 493], nivel: 1000 },
  { id: 'unova', nome: 'Unova', area: 'orre', dex: [494, 649], nivel: 5000 },
  { id: 'kalos', nome: 'Kalos', area: 'orre', dex: [650, 721], nivel: 10_000 },
  { id: 'alola', nome: 'Alola', area: 'orre', dex: [722, 809], nivel: 25_000 },
  { id: 'galar', nome: 'Galar', area: 'orre', dex: [810, 905], nivel: 40_000 },
  { id: 'paldea', nome: 'Paldea', area: 'orre', dex: [906, 1025], nivel: 75_000 },
];
const OUTLAND = { id: 'outland', nome: 'Outland' };

/** Todas as regiões, na ordem do mapa do jogo. */
export const TODAS_AS_REGIOES = [REGIOES[0], OUTLAND, ...REGIOES.slice(1)];

/** Em que aba do mapa a hunt fica, com a mesma regra do jogo. */
export function regiaoDaHunt(h, jogo) {
  const declarada = TODAS_AS_REGIOES.find((r) => r.id === h.regiao);
  if (declarada) return declarada;
  const area = h.area ?? jogo.areaNoMapa.get(h.slug);
  if (area === 'outland') return OUTLAND;

  const pontos = new Map();
  for (const { pokeId, pontos: n } of h.especies ?? []) {
    const dex = pokeId <= 1025 || jogo.semDex(pokeId) ? pokeId : pokeId % 1000;
    const r = REGIOES.find(({ dex: [de, ate] }) => dex >= de && dex <= ate);
    if (r) pontos.set(r, (pontos.get(r) ?? 0) + (n ?? 1));
  }
  const geracao = [...pontos].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (geracao && geracao.area === area) return geracao;
  return REGIOES.findLast((r) => h.nivel >= r.nivel) ?? REGIOES[0];
}

export const contaNova = (nome, cfg = null) => ({ nome, cfg, auto: estadoNovo(), mesclar: null, regras: null, eu: null, abates: [], desde: 0 });

/** Aplica uma mensagem do jogo (welcome, estado ou batalha) à conta. */
export function receber(c, m, jogo, agora = Date.now()) {
  if (m.t === 'welcome') {
    c.mesclar = jogo.delta.criarMescladorDeEstado();
    c.regras = {
      hunts: m.hunts ?? [],
      tabelaTipos: m.tabelaTipos ?? {},
      tiposBoost: m.tiposBoost ?? [],
      multHp: m.multHpSelvagem,
      multDano: m.multDanoSelvagem,
      ampliacao: m.ampliacaoHunt ?? 1.5,
      produtos: produtos({ bolas: m.catalogoBolas }, jogo.itens ?? []),
    };
    c.eu = c.mesclar(m.estado);
    c.abates = [];
    c.desde = agora;
  } else if (m.t === 'estado' && c.mesclar) {
    const antes = c.eu?.huntSlug;
    c.eu = c.mesclar(m.estado);
    if (c.eu?.huntSlug !== antes) {
      c.abates = [];
      c.desde = agora;
    }
  } else if (m.t === 'batalha' && c.mesclar) {
    for (const e of m.ev ?? []) if (e.k === 'morte' && e.quem === 'selvagem') c.abates.push(agora);
    while (c.abates[0] < agora - MS_MEDIDA) c.abates.shift();
  }
}

/** Abates/h de verdade, depois de pelo menos 2 minutos na mesma hunt. */
export function abatesMedidos(c, agora = Date.now()) {
  const ms = Math.min(MS_MEDIDA, agora - c.desde);
  return ms >= MS_MEDIDA_MINIMA && c.abates.length ? (c.abates.length / ms) * 3_600_000 : null;
}

const tiposDaEspecie = (esp) => [esp.type1, esp.type2].filter(Boolean);
const golpesNoNivel = (esp, nivel) => (esp.attacks ?? []).filter((a) => (a.learnLevel ?? 1) <= nivel);

function prepararPokemon(p, jogo) {
  const esp = jogo.especies.get(p.speciesId);
  if (!p.stats || !esp) return null;
  const golpes = golpesNoNivel(esp, p.level);
  if (p.tmElemental) golpes.push(jogo.tm.golpeTmElemental(p.tmElemental, p.tmFisico, { inicial: p.zmoveInicial === true }));
  return {
    nivel: p.level,
    tipos: p.tipos?.length ? p.tipos : tiposDaEspecie(esp),
    stats: p.stats,
    golpes: golpes.map((g) => ({ ...g, cooldownMs: jogo.recarga.cooldownGolpeComSpeed(g.cooldownMs, esp.baseSpeed, p.ivs?.speed) })),
    ivSpeed: Number(p.ivs?.speed) || 0,
    maxHp: Number(p.maxHp) || hpDeCombate(p.stats.hp),
  };
}

/** Bônus de XP agora. O servidor manda o total já pronto; daqui só saem as partes que venceram desde então. */
function bonusDeXp(eu, regras, jogo, agora) {
  const b = eu.bonusXp;
  if (!b) {
    return {
      tr: jogo.analise.multXpTreinador(eu, agora, regras.tiposBoost),
      pk: jogo.analise.multXpPokemon(eu, agora, regras.tiposBoost),
    };
  }
  const vencidas = (b.partes ?? []).filter((x) => Number(x.ate) > 0 && x.ate <= agora);
  const sem = (k) => vencidas.reduce((m, x) => m / (Number(x[k]) || 1), Number(b[k]) || 1);
  return { tr: sem('tr'), pk: sem('pk') };
}

/** Estimativa do pokémon `p` em todas as hunts que o jogo informou. */
export function calcular(jogo, c, p, { alvos, pocao }, agora = Date.now()) {
  const pk = prepararPokemon(p, jogo);
  if (!pk) return [];
  const { regras, eu } = c;
  const efetividade = (atq, tipos) =>
    amplificar(jogo.tipo.efetividade(atq, tipos[0], tipos[1] ?? null, regras.tabelaTipos), regras.ampliacao);
  const bonus = bonusDeXp(eu, regras, jogo, agora);
  const bonusLoot = jogo.analise.bonusLootPct(eu, agora, regras.tiposBoost);

  return regras.hunts.flatMap((h) => {
    const selvagens = (h.especies ?? []).flatMap((e) => {
      const esp = jogo.especies.get(e.pokeId);
      return esp ? [{
        nome: e.nome ?? esp.name,
        pontos: e.pontos,
        tipos: tiposDaEspecie(esp),
        stats: statsDoSelvagem(esp, h.nivel, jogo.multLendario(e.pokeId)),
        golpes: golpesNoNivel(esp, h.nivel),
      }] : [];
    });
    const r = simularHunt({
      pk, nivelHunt: h.nivel, selvagens, efetividade,
      multHp: regras.multHp, multDano: regras.multDano, alvosPorGolpe: alvos, pocao,
    });
    if (!r) return [];
    const media = jogo.analise.mediaPorKill(h, jogo.especies, bonusLoot);
    return [{
      h, regiao: regiaoDaHunt(h, jogo), selvagens, ...r,
      abates: r.abatesH,
      xpPk: r.abatesH * media.xp * bonus.pk,
      xpTr: r.abatesH * media.xp * bonus.tr,
      ouro: r.abatesH * media.gold,
    }];
  });
}
