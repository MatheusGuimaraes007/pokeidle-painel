// Aba Automático: reabastecimento e avisos por conta. Pede a compra ao painel, que confere e manda ao jogo.
import { avisos, estoque, MAX_POR_COMPRA, observar, proximaCompra, regraDe, situacao } from './automatico.mjs';

const $ = (id) => document.getElementById(id);
const num = (n) => Math.round(n).toLocaleString('pt-BR');
const SEM_CONFIG = { Restock: false, MinGold: 0, Rules: [] };
const PADRAO_ABAIXO = 50;
const PADRAO_COMPRAR = 100;
const inteiro = (texto, max) => Math.min(max, Math.max(0, Math.floor(Number(texto)) || 0));

export function criarAuto(contas, enviar) {
  let montada = null;
  const config = (c) => (c.cfg ??= structuredClone(SEM_CONFIG));

  function receber(id, c, m, agora = Date.now()) {
    observar(c.auto, c.eu, m, agora);
    if (!c.regras) return;
    const compra = proximaCompra(c.auto, c.eu, c.regras.produtos, c.cfg, agora);
    if (compra) {
      c.auto.pendente = { ...compra, em: agora, tinha: estoque(c.eu, compra) };
      c.auto.ultimaCompra = agora;
      c.auto.erro = null;
      enviar({ tipo: 'comprar', conta: id, kind: compra.tipo, id: compra.id, qtd: compra.qtd });
    }
    publicarAvisos(id, c, agora);
  }

  function publicarAvisos(id, c, agora) {
    const textos = avisos(c.auto, c.eu, c.regras?.produtos ?? [], c.cfg, agora);
    const chave = textos.join('\n');
    if (chave === (c.auto.avisado ?? '')) return;
    c.auto.avisado = chave;
    enviar({ tipo: 'avisos', conta: id, textos });
  }

  // Desconexão, conta parada e compra sem resposta dependem do tempo, não de uma mensagem nova.
  setInterval(() => {
    for (const [id, c] of contas) receber(id, c, { t: 'relogio' });
    pintar();
  }, 15_000);

  const escolhida = () => contas.get($('auto-conta').value);

  function salvar(id = $('auto-conta').value) {
    enviar({ tipo: 'config', conta: id, auto: config(contas.get(id)) });
    pintar();
  }

  function mudarRegra(c, p, mudanca) {
    const { Rules } = config(c);
    let r = regraDe(c.cfg, p);
    if (!r) Rules.push(r = { Kind: p.tipo, Id: p.id, On: false, Below: PADRAO_ABAIXO, Buy: PADRAO_COMPRAR });
    Object.assign(r, mudanca);
    salvar();
  }

  function celula(tr, conteudo, classe) {
    const td = document.createElement('td');
    if (classe) td.className = classe;
    td.append(conteudo);
    tr.append(td);
    return td;
  }

  function campoNumero(valor, titulo, max, aoMudar) {
    const i = Object.assign(document.createElement('input'), { type: 'number', min: 1, max, value: valor, title: titulo });
    i.addEventListener('change', () => {
      i.value = inteiro(i.value, max);
      aoMudar(Number(i.value));
    });
    return i;
  }

  /** Monta a tabela uma vez por conta: redesenhar a cada mensagem apagaria o que está sendo digitado. */
  function montar(c) {
    const cfg = config(c);
    $('auto-ligado').checked = cfg.Restock;
    $('auto-ouro').value = cfg.MinGold;
    let grupo = null;
    $('auto-linhas').replaceChildren(...c.regras.produtos.flatMap((p) => {
      const linhas = [];
      if (p.grupo !== grupo) {
        grupo = p.grupo;
        const titulo = document.createElement('tr');
        celula(titulo, grupo, 'grupo').colSpan = 7;
        linhas.push(titulo);
      }
      const r = regraDe(cfg, p);
      const tr = document.createElement('tr');
      const ligar = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !!r?.On, title: 'Reabastecer este item' });
      ligar.addEventListener('change', () => mudarRegra(c, p, { On: ligar.checked }));
      celula(tr, ligar);
      celula(tr, p.nome);
      celula(tr, num(p.preco));
      p.tdTem = celula(tr, '');
      celula(tr, campoNumero(r?.Below ?? PADRAO_ABAIXO, 'Compra quando tiver menos que isto', 1_000_000, (n) => mudarRegra(c, p, { Below: n })));
      celula(tr, campoNumero(r?.Buy ?? PADRAO_COMPRAR, 'Quantos comprar de cada vez', MAX_POR_COMPRA, (n) => mudarRegra(c, p, { Buy: n })));
      p.tdSituacao = celula(tr, '');
      return [...linhas, tr];
    }));
  }

  function pintar() {
    if (document.hidden || $('tela-auto').hidden) return;
    const select = $('auto-conta');
    const opcoes = [...contas].map(([id, c]) => [id, c.eu?.nick ? `${c.nome} (${c.eu.nick})` : c.nome]);
    if (select.dataset.chave !== JSON.stringify(opcoes)) {
      const antes = select.value;
      select.dataset.chave = JSON.stringify(opcoes);
      select.replaceChildren(...opcoes.map(([v, texto]) => new Option(texto, v)));
      if (contas.has(antes)) select.value = antes;
    }
    $('auto-avisos').replaceChildren(...[...contas].flatMap(([, x]) => (x.auto.avisado ? x.auto.avisado.split('\n') : []).map((texto) => {
      const li = document.createElement('li');
      li.textContent = `${x.nome}: ${texto}`;
      return li;
    })));
    const c = escolhida();
    const pronta = !!c?.eu;
    $('auto-corpo').hidden = !pronta;
    $('auto-aviso').textContent = pronta ? '' : c ? `Entre no jogo na aba da conta "${c.nome}" para configurar.` : 'Nenhuma conta aberta.';
    if (!pronta) {
      montada = null;
      return;
    }
    if (montada !== c.regras) {
      montar(c);
      montada = c.regras;
    }
    const agora = Date.now();
    $('auto-tem-ouro').textContent = `Ouro agora: ${Number.isFinite(c.eu.gold) ? num(c.eu.gold) : '?'}`;
    for (const p of c.regras.produtos) {
      const tem = estoque(c.eu, p);
      p.tdTem.textContent = tem === null ? '?' : num(tem);
      p.tdSituacao.textContent = situacao(c.auto, c.eu, p, regraDe(c.cfg, p), config(c), agora);
    }
    const compras = [...contas].flatMap(([, x]) => x.auto.historico.map((h) => ({ ...h, conta: x })))
      .sort((x, y) => y.em - x.em).slice(0, 20);
    $('auto-historico').replaceChildren(...compras.map((h) => {
      const p = h.conta.regras?.produtos.find((q) => q.tipo === h.tipo && q.id === h.id);
      const li = document.createElement('li');
      li.textContent = `${new Date(h.em).toLocaleTimeString('pt-BR')} · ${h.conta.nome}: ${num(h.qtd)}× ${p?.nome ?? h.id}`
        + (p ? ` (${num(p.preco * h.qtd)} de ouro)` : '');
      return li;
    }));
  }

  $('auto-conta').addEventListener('change', () => {
    montada = null;
    pintar();
  });
  $('auto-ligado').addEventListener('change', () => {
    config(escolhida()).Restock = $('auto-ligado').checked;
    salvar();
  });
  $('auto-ouro').addEventListener('change', () => {
    config(escolhida()).MinGold = inteiro($('auto-ouro').value, Number.MAX_SAFE_INTEGER);
    $('auto-ouro').value = escolhida().cfg.MinGold;
    salvar();
  });
  $('auto-copiar').addEventListener('click', () => {
    const cfg = config(escolhida());
    for (const [id, c] of contas) {
      c.cfg = structuredClone(cfg);
      salvar(id);
    }
  });

  return { receber, pintar };
}
