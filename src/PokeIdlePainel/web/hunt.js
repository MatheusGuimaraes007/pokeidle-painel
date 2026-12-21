// Abas Hunt e Automático: recebe do painel as mensagens de cada conta. A Hunt só mostra; a Automático está em auto.js.
import { criarAuto } from './auto.js';
import { abatesMedidos, calcular, carregarJogo, contaNova, receber, TODAS_AS_REGIOES } from './dados.mjs';

const $ = (id) => document.getElementById(id);
const num = (n) => Math.round(n).toLocaleString('pt-BR');
const decimal = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const NOME_TIPO = {
  NORMAL: 'Normal', FIRE: 'Fogo', WATER: 'Água', GRASS: 'Planta', ELECTRIC: 'Elétrico', ICE: 'Gelo', FIGHTING: 'Lutador',
  POISON: 'Veneno', GROUND: 'Terra', FLYING: 'Voador', PSYCHIC: 'Psíquico', BUG: 'Inseto', ROCK: 'Pedra', GHOST: 'Fantasma',
  DRAGON: 'Dragão', DARK: 'Sombrio', STEEL: 'Aço', FAIRY: 'Fada',
};
const nomeTipo = (t) => NOME_TIPO[t] ?? t;
const ALVOS_COM_AOE = 4;

const contas = new Map();
const enviar = (m) => window.chrome.webview.postMessage(m);
const auto = criarAuto(contas, enviar);
let jogo = null;
let falha = null;
let pokemonEscolhido = ''; // vazio = o que está em campo
let ultimo = { escolha: null, chave: null, em: 0, linhas: [] };
const MS_ENTRE_CONTAS = 30_000;

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto != null) e.textContent = texto;
  return e;
}

function preencher(select, opcoes, atual) {
  const chave = JSON.stringify(opcoes);
  if (select.dataset.chave !== chave) {
    select.dataset.chave = chave;
    select.replaceChildren(...opcoes.map(([v, texto]) => new Option(texto, v)));
  }
  select.value = opcoes.some(([v]) => v === atual) ? atual : opcoes[0][0];
}

function avisar(texto) {
  $('aviso').textContent = texto;
  $('tabela').hidden = !!texto;
  if (texto) $('resumo').replaceChildren();
}

function pintar() {
  auto.pintar();
  if (document.hidden || $('tela-hunt').hidden) return; // outra aba do painel: não gasta processador à toa
  if (falha) return avisar(`A tela de Hunt não carregou: ${falha}. Clique em "Recarregar todas" para tentar de novo.`);
  if (!jogo) return avisar('Carregando os dados do jogo…');
  if (!contas.size) return avisar('Nenhuma conta aberta.');

  preencher($('conta'), [...contas].map(([id, c]) => [id, c.eu?.nick ? `${c.nome} (${c.eu.nick})` : c.nome]),
    $('conta').value || localStorage.getItem('conta'));
  const c = contas.get($('conta').value);
  if (!c.eu) return avisar(`Entre no jogo na aba da conta "${c.nome}" para ver as hunts dela.`);

  const p = escolherPokemon(c.eu);
  if (!p) return avisar('Coloque um pokémon em campo ou escolha um na lista.');
  if (!c.regras.hunts.length) return avisar('O jogo não mandou a lista de hunts. Recarregue a conta.');

  const alvos = $('alvos').value === 'auto' ? (p.tmAoe ? ALVOS_COM_AOE : 1) : Number($('alvos').value);
  const opcoes = { alvos, pocao: $('pocao').checked };
  // Trocar a escolha refaz a conta na hora. Subir de nível muda pouco e acontece o tempo todo: no máximo a cada 30 s.
  const escolha = JSON.stringify([$('conta').value, c.regras.hunts.length, p.id, p.speciesId, p.tmElemental, p.tmFisico, opcoes]);
  const chave = JSON.stringify([p.level, p.stats, p.maxHp, c.eu.bonusXp, c.eu.loja, c.eu.guildBonusPct]);
  if (ultimo.escolha !== escolha || (ultimo.chave !== chave && Date.now() - ultimo.em >= MS_ENTRE_CONTAS)) {
    ultimo = { escolha, chave, em: Date.now(), linhas: calcular(jogo, c, p, opcoes) };
  }
  if (!ultimo.linhas.length) return avisar(`Não achei os dados de ${p.nome} no catálogo do jogo.`);

  avisar('');
  const ordem = $('ordem').value;
  const nivel = Number(c.eu.level) || 0;
  const todas = [...ultimo.linhas].sort((x, y) => y[ordem] - x[ordem]);
  const existentes = new Set(todas.map((l) => l.regiao.id));
  preencher($('regiao'), [['', 'Todas'], ...TODAS_AS_REGIOES.filter((r) => existentes.has(r.id)).map((r) => [r.id, r.nome])],
    $('regiao').value || localStorage.getItem('regiao'));
  const regiao = $('regiao').value;
  const daRegiao = todas.filter((l) => !regiao || l.regiao.id === regiao);
  const melhor = daRegiao.find((l) => l.h.nivel <= nivel && l.risco < 1 && l.abates > 0);
  const atual = todas.find((l) => l.h.slug === c.eu.huntSlug);
  const busca = $('busca').value.trim().toLowerCase();
  const visiveis = daRegiao.filter((l) =>
    (!$('liberadas').checked || l.h.nivel <= nivel) &&
    (!$('seguras').checked || l.risco < 1) &&
    (!busca || [l.h.nome, ...l.selvagens.flatMap((s) => [s.nome, ...s.tipos.map(nomeTipo)])]
      .some((t) => t.toLowerCase().includes(busca))));

  $('linhas').replaceChildren(...visiveis.slice(0, 200).map((l, i) => linha(l, i, l === melhor, l === atual, l.h.nivel > nivel)));
  if (!visiveis.length) {
    const vazio = el('td', 'vazio', 'Nenhuma hunt com esses filtros.'
      + ($('liberadas').checked ? ' Desmarque "Só as do meu nível" para ver também as que ainda não abriram.' : ''));
    vazio.colSpan = 13;
    $('linhas').append(el('tr'));
    $('linhas').lastChild.append(vazio);
  }
  pintarResumo(c, melhor, atual, ordem);
}

function escolherPokemon(eu) {
  const lista = (eu.pokemons ?? []).filter((p) => p.stats);
  const ativo = lista.find((p) => p.id === eu.activeId);
  const nome = (p) => `${p.apelido || p.nome} Nv ${num(p.level)}${p.shiny ? ' ✨' : ''}`;
  const outros = lista.filter((p) => p !== ativo).sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99) || b.level - a.level);
  preencher($('pokemon'), [
    ['', `Em campo: ${ativo ? nome(ativo) : 'nenhum'}`],
    ...outros.map((p) => [String(p.id), (p.slot != null ? 'Equipe: ' : 'Guardado: ') + nome(p)]),
  ], pokemonEscolhido);
  return $('pokemon').value ? lista.find((p) => String(p.id) === $('pokemon').value) : ativo;
}

function linha(l, i, melhor, atual, travada) {
  const tr = el('tr', [melhor && 'melhor', travada && 'travada'].filter(Boolean).join(' '));
  const nome = el('td', '', l.h.nome);
  if (melhor) nome.append(el('span', 'selo ok', 'melhor'));
  if (atual) nome.append(el('span', 'selo atual', 'você está aqui'));
  const quem = el('td');
  l.selvagens.forEach((s, k) => quem.append(k ? ', ' : '', s.nome, ...s.tipos.map((t) => el('span', 'tipo', nomeTipo(t)))));
  tr.append(
    el('td', '', i + 1), nome, el('td', '', l.regiao.nome), el('td', '', num(l.h.nivel)), quem,
    el('td', '', num(l.xpPk)), el('td', '', num(l.xpTr)), el('td', '', num(l.ouro)), el('td', '', num(l.abates)),
    el('td', '', Number.isFinite(l.msPorAbate) ? `${decimal(l.msPorAbate / 1000)} s` : 'não derrota'),
    el('td', l.risco >= 1 ? 'risco-alto' : l.risco >= 0.5 ? 'risco-medio' : '',
      l.risco >= 1 ? 'mata em 1 golpe' : `${Math.round(l.risco * 100)}%`),
    el('td', '', decimal(l.mortesH)),
    el('td', '', l.melhorGolpe ?? '—'),
  );
  return tr;
}

function pintarResumo(c, melhor, atual, ordem) {
  const partes = [];
  if (melhor) partes.push($('regiao').value ? 'Melhor nesta região: ' : 'Melhor agora: ', el('b', '', melhor.h.nome), ` (${melhor.regiao.nome})`);
  if (melhor && melhor === atual) partes.push(' — você já está nela');
  else if (melhor && atual?.[ordem] > 0) {
    const ganho = Math.round((melhor[ordem] / atual[ordem] - 1) * 100);
    partes.push(` — ${ganho >= 0 ? `rende ${num(ganho)}% a mais` : `rende ${num(-ganho)}% a menos, mas é mais segura`} que `,
      el('b', '', atual.h.nome), ` (${atual.regiao.nome}), onde você está`);
  }
  const medido = abatesMedidos(c);
  if (atual && medido) partes.push(` · Medido agora: ${num(medido)} abates/h (estimado: ${num(atual.abates)})`);
  $('resumo').replaceChildren(...partes);
}

// ---------- Início ----------

const PREFS = ['conta', 'regiao', 'ordem', 'alvos', 'liberadas', 'seguras', 'pocao'];
for (const id of PREFS) {
  const campo = $(id);
  const propriedade = campo.type === 'checkbox' ? 'checked' : 'value';
  const salvo = localStorage.getItem(id);
  // As listas de conta e região só existem depois que o jogo responde; pintar() recupera a escolha.
  if (salvo != null && id !== 'conta' && id !== 'regiao') campo[propriedade] = propriedade === 'checked' ? salvo === 'true' : salvo;
  campo.addEventListener('change', () => {
    localStorage.setItem(id, campo[propriedade]);
    if (id === 'conta') pokemonEscolhido = '';
    pintar();
  });
}
$('pokemon').addEventListener('change', () => {
  pokemonEscolhido = $('pokemon').value;
  pintar();
});
$('busca').addEventListener('input', pintar);
document.addEventListener('visibilitychange', pintar);

// As contas mandam muitas mensagens por segundo: a tela é redesenhada no máximo a cada 2 s.
let pintura = null;
const agendarPintura = () => {
  pintura ??= setTimeout(() => {
    pintura = null;
    pintar();
  }, 2000);
};

function tratar(m) {
  if (m.tipo === 'tela') {
    $('tela-hunt').hidden = m.tela !== 'hunt';
    $('tela-auto').hidden = m.tela !== 'auto';
    pintar();
    return;
  }
  if (m.tipo === 'contas') {
    const ids = new Set(m.contas.map((x) => x.id));
    for (const id of contas.keys()) if (!ids.has(id)) contas.delete(id);
    for (const { id, nome, auto: cfg } of m.contas) {
      if (contas.has(id)) contas.get(id).nome = nome;
      else contas.set(id, contaNova(nome, cfg));
    }
    pintar();
    return;
  }
  const c = contas.get(m.conta);
  if (!c) return;
  if (m.tipo === 'saiu') {
    const nova = contaNova(c.nome, c.cfg);
    nova.auto.historico = c.auto.historico;
    nova.auto.avisado = c.auto.avisado;
    contas.set(m.conta, nova);
    pintar();
  } else if (m.tipo === 'jogo') {
    const primeira = !c.eu;
    const dados = JSON.parse(m.dados);
    receber(c, dados, jogo);
    auto.receber(m.conta, c, dados);
    if (primeira) pintar();
    else agendarPintura();
  }
}

const espera = []; // mensagens que chegaram antes do catálogo
window.chrome.webview.addEventListener('message', ({ data }) => {
  if (jogo || data.tipo === 'tela') tratar(data);
  else if (!falha) espera.push(data);
});
enviar('pronto');
pintar();
try {
  jogo = await carregarJogo();
  for (const m of espera.splice(0)) tratar(m);
} catch (e) {
  falha = e.message;
  espera.length = 0;
}
pintar();
