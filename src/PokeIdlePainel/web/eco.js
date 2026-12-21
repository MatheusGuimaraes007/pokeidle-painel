// Eco: conta ao painel o que a pessoa clicou nesta conta e repete aqui o que ela clicou nas outras.
// O painel só coloca este arquivo na página do jogo enquanto o Eco está ligado.
// Procura o mesmo botão pelo id, pelos dados e pelo texto, nunca pela posição na tela. Na dúvida, não clica e avisa.
(() => {
  const CLICAVEL = 'button, a, summary, [role=button], [role=switch], [role=tab], [role=menuitem], [data-modal], [data-slug], [data-hunt]';
  // Só vale na conta em que a pessoa clicou: entrar, verificação humana, conversa, dinheiro de verdade,
  // negócios entre jogadores, venda de pokémon e o "Sim" das confirmações.
  const PROIBIDO = ['#portal', '#desafio-humano', '#confirmar-sim', '[id^="chat"]', '#amigo-coins', '#mk-corpo[data-aba="pokemons"]',
    ...['shop', 'community', 'diamantes', 'deposito', 'withdraw', 'kyc', 'amigos'].map((m) => `[data-modal="${m}"]`),
    'input[type=password]', 'input[type=file]', 'a[href^="http"]'].join();
  // Em Configurações, só os interruptores e as categorias: segurança e dados da conta ficam de fora.
  const proibido = (e) => !!e.closest(PROIBIDO)
    || (!!e.closest('.modal-caixa[data-modal="configuracoes"]') && !e.matches('.cfg-toggle, .cfg-cat, #modal-fechar'));
  const MS_PROCURAR = 3000;
  const webview = window.chrome.webview;
  let ligado = true;
  let fila = Promise.resolve();

  const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
  // Números mudam de conta para conta (estoque, nível); o que vem depois do travessão é a situação do item ("acabou").
  const rotulo = (e) => (e.getAttribute('aria-label') || e.title || e.textContent || e.name || '')
    .split(' — ')[0].replace(/\d[\d.,]*/g, '#').replace(/\s+/g, ' ').trim().slice(0, 80);
  const dados = (e) => JSON.stringify(Object.entries(e.dataset).sort());
  const visivel = (e) => e.getClientRects().length > 0;
  const aceso = (e) => ['on', 'ativo', 'ativa', 'active', 'selected'].some((c) => e.classList.contains(c))
    || ['aria-pressed', 'aria-selected', 'aria-checked'].some((a) => e.getAttribute(a) === 'true');
  const classe = (e) => e.classList[0] ?? '';

  /** Elementos do mesmo tipo dentro da mesma área que poderiam ser "o mesmo" que `d` descreve. */
  function iguais(d) {
    const area = d.area ? document.getElementById(d.area) : document.body;
    return area ? [...area.querySelectorAll(d.tag)].filter((e) =>
      !e.id && visivel(e) && classe(e) === d.classe && dados(e) === d.dados && rotulo(e) === d.rotulo) : [];
  }

  function descrever(e) {
    const d = { tag: e.localName, id: e.id, rotulo: rotulo(e), dados: dados(e), classe: classe(e), area: e.parentElement?.closest('[id]')?.id ?? '' };
    const lista = e.id ? [] : iguais(d);
    return { ...d, quantos: lista.length, qual: lista.indexOf(e) };
  }

  function achar(d) {
    if (d.id) {
      const e = document.getElementById(d.id);
      return e?.localName === d.tag && visivel(e) ? e : null;
    }
    const lista = iguais(d);
    return lista.length === d.quantos ? lista[d.qual] ?? null : null;
  }

  const contar = (e, acao) => webview.postMessage({ eco: 'acao', alvo: descrever(e), ...acao });

  document.addEventListener('click', (ev) => {
    if (!ligado || !ev.isTrusted) return; // os cliques repetidos não são "da pessoa": não voltam para as outras contas
    const e = ev.target.closest?.(CLICAVEL);
    if (e && !proibido(e)) contar(e, { tipo: 'clique', aceso: aceso(e) });
  }, true);

  document.addEventListener('change', (ev) => {
    const e = ev.target;
    if (!ligado || !ev.isTrusted || !e.matches?.('input, select, textarea') || proibido(e)) return;
    if (e.type === 'checkbox' || e.type === 'radio') contar(e, { tipo: 'marca', marcado: e.checked });
    else contar(e, { tipo: 'valor', valor: e.value });
  }, true);

  async function repetir(m) {
    let e = null;
    for (const fim = Date.now() + MS_PROCURAR; ligado; await espera(100)) {
      e = achar(m.alvo);
      if ((e && !e.disabled) || Date.now() > fim) break;
    }
    if (!ligado) return;
    if (!e || e.disabled) return webview.postMessage({ eco: 'falhou', rotulo: m.alvo.rotulo || m.alvo.id });
    if (proibido(e)) return;
    if (m.tipo === 'clique') {
      if (aceso(e) === m.aceso) e.click(); // diferente: esta conta já está como a outra ficou
    } else if (m.tipo === 'marca') {
      if (e.checked !== m.marcado) e.click();
    } else if (e.value !== m.valor) {
      e.value = m.valor;
      for (const tipo of ['input', 'change']) e.dispatchEvent(new Event(tipo, { bubbles: true }));
    }
  }

  webview.addEventListener('message', ({ data }) => {
    if (data?.eco === 'ligar') ligado = true;
    else if (data?.eco === 'desligar') ligado = false;
    else if (data?.eco === 'acao' && ligado) fila = fila.then(() => repetir(data)).catch(() => {});
  });
})();
