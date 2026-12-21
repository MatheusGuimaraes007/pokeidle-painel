// Estimativa de hunt para um pokémon. Segue as regras que o jogo documenta na Poképédia (Combate e Tipos).
// Não acessa a rede nem a tela: tudo entra por parâmetro, para poder ser testado sozinho.

const HP_COMBATE = 12;
const IV_MEDIO = 16;
const MS_ENTRE_ALVOS = 600 + 2000; // os mesmos tempos que o jogo usa na estimativa dele (hunt-analyser.mjs)
const MS_ENTRE_ONDAS = 2600;
const MAX_MOBS = 16;
const MS_ATAQUE = 900;
const MS_ATAQUE_SELVAGEM = 1400;
const MS_INVESTIDA = 2000;
const PODER_INVESTIDA = 30;
const DANO_MEDIO = 0.925; // sorteio de 0,85 a 1,00
const MS_SIMULADOS = 600_000;

export function hpDeCombate(hp) {
  return Math.max(24, Math.round(hp * HP_COMBATE));
}

/** Na hunt a vantagem e a desvantagem de tipo são mais fortes que na tabela. */
export function amplificar(v, fator) {
  if (v === 0 || v === 1) return v;
  return v > 1 ? 1 + (v - 1) * fator : v / fator;
}

/** Atributos de um selvagem comum (IV médio, qualidade 1) no nível da hunt. */
export function statsDoSelvagem(esp, nivel, multLendario = 1) {
  const s = (base) => Math.max(1, Math.round(((Number(base) || 0) + 2 * IV_MEDIO) * (nivel / 100) * multLendario));
  return { hp: s(esp.baseHp), atk: s(esp.baseAtk), def: s(esp.baseDef), spAtk: s(esp.baseSpAtk), spDef: s(esp.baseSpDef) };
}

/** Dano de um golpe com o sorteio no máximo (1,00). */
export function danoMaximo(nivel, golpe, tiposAtacante, atacante, defensor, efetividade) {
  if (!(efetividade > 0) || !(golpe.power > 0)) return 0;
  const fisico = golpe.category === 'PHYSICAL';
  const atk = fisico ? atacante.atk : atacante.spAtk;
  const def = Math.max(1, fisico ? defensor.def : defensor.spDef);
  const base = (((2 * nivel) / 5 + 2) * golpe.power * (atk / def)) / 50 + 2;
  return base * (tiposAtacante.includes(golpe.type) ? 1.5 : 1) * efetividade;
}

/** Golpes que ferem o alvo, do maior dano para o menor, com a Investida por último. */
function golpesContra({ nivel, tipos, stats, golpes, ivSpeed }, alvo, efetividade, mult = 1) {
  const lista = golpes.map((g, k) => ({
    k, // posição do golpe: identifica o mesmo golpe contra alvos diferentes
    nome: g.name,
    cd: Number(g.cooldownMs) || 0,
    max: danoMaximo(nivel, g, tipos, stats, alvo.stats, efetividade(g.type, alvo.tipos)) * mult,
  }));
  const tipoBasico = tipos.find((t) => efetividade(t, alvo.tipos) > 0);
  if (tipoBasico) {
    const g = { power: PODER_INVESTIDA, type: tipoBasico, category: 'PHYSICAL' };
    lista.push({
      k: golpes.length,
      nome: 'Investida',
      basico: true,
      cd: MS_INVESTIDA - 10 * ivSpeed,
      max: danoMaximo(nivel, g, tipos, stats, alvo.stats, efetividade(tipoBasico, alvo.tipos)) * mult,
    });
  }
  return lista.filter((g) => g.max > 0).sort((a, b) => !!a.basico - !!b.basico || b.max - a.max);
}

/** Dano médio por ms de um selvagem batendo sem parar, e o golpe mais forte dele. */
function ataqueDoSelvagem(golpes) {
  if (!golpes.length) return { porMs: 0, maior: 0, cdMaior: Infinity };
  const pronto = golpes.map(() => 0);
  const fim = 120_000;
  let t = 0;
  let total = 0;
  while (t < fim) {
    const i = pronto.findIndex((p) => p <= t);
    if (i < 0) {
      t = Math.min(...pronto);
      continue;
    }
    total += golpes[i].max * DANO_MEDIO;
    pronto[i] = t + golpes[i].cd;
    t += MS_ATAQUE_SELVAGEM;
  }
  const maior = golpes.reduce((a, b) => (b.max > a.max ? b : a));
  return { porMs: total / fim, maior: maior.max, cdMaior: Math.max(maior.cd, MS_ATAQUE_SELVAGEM) };
}

/** Uma onda (índices das espécies) na proporção dos pontos de spawn da hunt. */
export function montarOnda(especies) {
  const total = especies.reduce((s, e) => s + (Number(e.pontos) || 0), 0);
  if (!(total > 0)) return especies.map((_, i) => i);
  const n = Math.max(1, Math.min(MAX_MOBS, Math.round(total)));
  return Array.from({ length: n }, (_, k) => {
    let resto = ((k + 0.5) / n) * total;
    const i = especies.findIndex((e) => (resto -= Number(e.pontos) || 0) <= 0);
    return i < 0 ? especies.length - 1 : i;
  });
}

/**
 * Simula 10 minutos de caça. Devolve null se não há selvagens conhecidos.
 * pk: { nivel, tipos, stats, golpes, ivSpeed, maxHp }
 * selvagens: [{ pontos, tipos, stats, golpes }]
 * efetividade: (tipoDoGolpe, tiposDoAlvo) => multiplicador já amplificado
 */
export function simularHunt({
  pk, nivelHunt, selvagens, efetividade, multHp = 5, multDano = 1.8, alvosPorGolpe = 1, pocao = false,
}) {
  if (!selvagens.length) return null;
  const tipos = selvagens.map((s) => ({
    hp: hpDeCombate(s.stats.hp) * multHp,
    meus: golpesContra(pk, s, efetividade),
    danoDe: new Float64Array(pk.golpes.length + 1),
    dele: ataqueDoSelvagem(golpesContra(
      { nivel: nivelHunt, tipos: s.tipos, stats: s.stats, golpes: s.golpes, ivSpeed: 0 }, pk, efetividade, multDano,
    )),
  }));
  for (const x of tipos) for (const g of x.meus) x.danoDe[g.k] = g.max * DANO_MEDIO;
  const onda = montarOnda(selvagens);
  const intervalo = Math.max(400, MS_ATAQUE - 10 * pk.ivSpeed);
  const pronto = new Float64Array(pk.golpes.length + 1);
  const danoPorGolpe = new Float64Array(pk.golpes.length + 1);
  let t = 0;
  let abates = 0;
  let recebido = 0;
  let msLutando = 0;
  let mortesDeUmGolpe = 0;

  while (t < MS_SIMULADOS) {
    let vivos = onda.map((i) => ({ i, hp: tipos[i].hp }));
    let alvo = null;
    while (vivos.length && t < MS_SIMULADOS) {
      if (alvo !== vivos[0]) {
        alvo = vivos[0];
        t += MS_ENTRE_ALVOS;
      }
      const { meus, dele } = tipos[alvo.i];
      if (!meus.length) {
        t = MS_SIMULADOS; // imune a tudo: fica preso neste selvagem
        break;
      }
      const inicio = t;
      const golpe = meus.find((g) => pronto[g.k] <= t);
      if (golpe) {
        pronto[golpe.k] = t + golpe.cd;
        const atingidos = Math.min(vivos.length, golpe.basico ? 1 : alvosPorGolpe);
        let caiu = false;
        for (let n = 0; n < atingidos; n++) {
          const m = vivos[n];
          const dano = Math.min(m.hp, tipos[m.i].danoDe[golpe.k]);
          m.hp -= dano;
          abates += dano / tipos[m.i].hp; // conta também o selvagem que ficou pela metade no fim
          danoPorGolpe[golpe.k] += dano;
          caiu ||= m.hp <= 0.5;
        }
        if (caiu) vivos = vivos.filter((m) => m.hp > 0.5);
        t += intervalo;
      } else {
        t = Math.max(t + 1, meus.reduce((menor, g) => Math.min(menor, pronto[g.k]), Infinity));
      }
      const passou = t - inicio;
      msLutando += passou;
      recebido += dele.porMs * passou;
      if (dele.maior >= pk.maxHp) mortesDeUmGolpe += passou / dele.cdMaior;
    }
    t += MS_ENTRE_ONDAS;
  }

  const porHora = 3_600_000 / t;
  const maior = Math.max(...tipos.map((x) => x.dele.maior));
  const melhor = danoPorGolpe.indexOf(Math.max(...danoPorGolpe));
  return {
    abatesH: abates * porHora,
    msPorAbate: abates > 0 ? msLutando / abates : Infinity,
    risco: maior / pk.maxHp,
    // Com poção a vida é recomposta entre golpes: só derruba o golpe que mata de uma vez.
    mortesH: (pocao ? mortesDeUmGolpe : Math.max(recebido / pk.maxHp, mortesDeUmGolpe)) * porHora,
    melhorGolpe: abates > 0 ? pk.golpes[melhor]?.name ?? 'Investida' : null,
  };
}
