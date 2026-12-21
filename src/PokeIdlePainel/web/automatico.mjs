// Regras da aba Automático: quando reabastecer e o que avisar. Só decide; quem manda a compra ao jogo é o painel.
export const MAX_POR_COMPRA = 9999; // o mesmo limite da loja do jogo
const MS_CONFIRMAR = 20_000;
const MS_ESPERA = 60_000;
const MS_ESPERA_MAXIMA = 30 * 60_000;
const MS_ENTRE_COMPRAS = 5000;
const MS_DESCONECTADA = 60_000;
const MS_PARADA = 5 * 60_000;

/** O que a loja do jogo vende por ouro e que dá para reabastecer. */
export function produtos(regras, itens) {
  const porPreco = (a, b) => a.preco - b.preco;
  const doGrupo = (grupo, categoria) => itens.filter((i) => i.category === categoria && i.npcPrice > 0)
    .map((i) => ({ grupo, tipo: 'item', id: i.id, nome: i.name, preco: i.npcPrice })).sort(porPreco);
  return [
    ...(regras.bolas ?? []).filter((b) => b.compravel && b.priceGold > 0)
      .map((b) => ({ grupo: 'Pokébolas', tipo: 'ball', id: b.id, nome: b.nome, preco: b.priceGold })).sort(porPreco),
    ...doGrupo('Poções', 'heal'),
    ...doGrupo('Revives', 'revive'),
  ];
}

export const estadoNovo = () => ({
  pendente: null, esperas: new Map(), ultimaCompra: -Infinity, historico: [], erro: null,
  captcha: false, semItens: false, caiuEm: null, paradaDesde: null,
});

const chave = (p) => `${p.tipo}:${p.id}`;

/** Quantos a conta tem, ou null se o jogo ainda não disse. */
export function estoque(eu, p) {
  const bolsa = p.tipo === 'ball' ? eu?.balls : eu?.items;
  return bolsa ? Number(bolsa[p.id]) || 0 : null;
}

const foraDeHunt = (eu) => !!eu && (eu.noCentro === true
  || !(eu.huntSlug || eu.safari?.dentro || eu.torre || eu.boss?.arena || eu.mistico || eu.casa));

/** Acompanha as mensagens do jogo. `eu` já é o estado da conta depois da mensagem. */
export function observar(a, eu, m, agora) {
  if (m.t === 'captcha.pedir') a.captcha = true;
  else if (m.t === 'captcha.ok') a.captcha = false;
  else if (m.t === 'painel.caiu') a.caiuEm ??= agora;
  else if (m.t === 'erro') a.erro = String(m.msg ?? m.chave ?? '').slice(0, 80);
  else if (m.t === 'welcome') Object.assign(a, { captcha: false, caiuEm: null, pendente: null });
  else if (m.t === 'batalha') {
    for (const e of m.ev ?? []) {
      if (e.k === 'autoHuntSemItens') a.semItens = true;
      else if (e.k === 'hunt') a.semItens = false;
    }
  }
  a.paradaDesde = foraDeHunt(eu) ? a.paradaDesde ?? agora : null;

  const p = a.pendente;
  if (!p) return;
  if (estoque(eu, p) >= p.tinha + p.qtd / 2) { // metade: parte pode já ter sido gasta na luta
    a.historico.unshift({ em: agora, tipo: p.tipo, id: p.id, qtd: p.qtd });
    a.historico.length = Math.min(a.historico.length, 20);
    a.esperas.delete(chave(p));
    a.pendente = null;
  } else if (agora - p.em >= MS_CONFIRMAR) {
    const falhas = (a.esperas.get(chave(p))?.falhas ?? 0) + 1;
    a.esperas.set(chave(p), { falhas, ate: agora + Math.min(MS_ESPERA_MAXIMA, MS_ESPERA * 2 ** (falhas - 1)), motivo: a.erro });
    a.pendente = null;
  }
}

const valida = (r) => r?.On && r.Below > 0 && r.Buy > 0;
const falta = (eu, p, r) => {
  const tem = estoque(eu, p);
  return tem !== null && tem < r.Below;
};
const cabeNoOuro = (eu, p, r, cfg) =>
  Math.min(r.Buy, MAX_POR_COMPRA, Math.floor((eu.gold - (cfg.MinGold || 0)) / p.preco));
export const regraDe = (cfg, p) => cfg?.Rules?.find((r) => r.Kind === p.tipo && r.Id === p.id);

/** A próxima compra a fazer agora, ou null. */
export function proximaCompra(a, eu, lista, cfg, agora) {
  if (!cfg?.Restock || !Number.isFinite(eu?.gold) || a.captcha || a.caiuEm !== null) return null;
  if (a.pendente || agora - a.ultimaCompra < MS_ENTRE_COMPRAS) return null;
  for (const p of lista) {
    const r = regraDe(cfg, p);
    if (!valida(r) || !falta(eu, p, r) || a.esperas.get(chave(p))?.ate > agora) continue;
    const qtd = cabeNoOuro(eu, p, r, cfg);
    if (qtd >= 1) return { tipo: p.tipo, id: p.id, qtd };
  }
  return null;
}

/** Texto da coluna Situação de um produto. */
export function situacao(a, eu, p, r, cfg, agora) {
  if (!valida(r)) return '';
  if (!cfg.Restock) return 'compra desligada nesta conta';
  if (a.pendente && chave(a.pendente) === chave(p)) return 'comprando…';
  if (!falta(eu, p, r)) return 'ok';
  if (a.captcha) return 'esperando a verificação do jogo';
  if (cabeNoOuro(eu, p, r, cfg) < 1) return 'falta ouro';
  const espera = a.esperas.get(chave(p));
  if (espera?.ate > agora) {
    return `o jogo não confirmou${espera.motivo ? ` (${espera.motivo})` : ''}; tenta de novo em ${Math.ceil((espera.ate - agora) / 60_000)} min`;
  }
  return 'vai comprar';
}

/** O que precisa da atenção de quem joga. */
export function avisos(a, eu, lista, cfg, agora) {
  const textos = [];
  if (a.captcha) textos.push('o jogo pediu a verificação humana: responda nesta conta');
  if (a.caiuEm !== null && agora - a.caiuEm >= MS_DESCONECTADA) textos.push('desconectada do jogo');
  if (a.semItens) textos.push('parou: sem poção nem revive');
  else if (a.paradaDesde !== null && agora - a.paradaDesde >= MS_PARADA) textos.push('fora de hunt há mais de 5 minutos');
  if (cfg?.Restock && Number.isFinite(eu?.gold)) {
    const sem = lista.filter((p) => {
      const r = regraDe(cfg, p);
      return valida(r) && falta(eu, p, r) && cabeNoOuro(eu, p, r, cfg) < 1;
    });
    if (sem.length) textos.push(`falta ouro para ${sem.map((p) => p.nome).join(', ')}`);
  }
  return textos;
}
