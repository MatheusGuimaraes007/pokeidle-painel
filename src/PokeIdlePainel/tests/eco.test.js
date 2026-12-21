// Rodar: node --test "src/PokeIdlePainel/tests/*.test.*"
// O eco com cliques de verdade: duas "contas" lado a lado no Chrome invisível, ligadas como o painel liga.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Mesmos nomes e formatos das telas do jogo.
const CONTA = `<!doctype html><body>
  <div id="auto-corpo">
    <label id="rotulo"><input type="checkbox" id="auto-revive"> Usar Revive</label>
    <div id="auto-potion-opts"></div>
    <input type="range" id="limiar" min="10" max="100" step="10" value="30">
  </div>
  <button id="abrir">Mapa</button>
  <div id="modal" hidden></div>
  <div id="lista"></div>
  <button id="soA">Só existe na primeira</button>
  <button id="chat-enviar">Enviar</button>
  <div id="portal"><button id="entrar">Entrar</button></div>
  <div id="confirmar"><button id="confirmar-sim">Sim</button><button id="confirmar-nao">Não</button></div>
  <div class="modal-caixa" data-modal="configuracoes">
    <button class="cfg-toggle" role="switch" aria-checked="false" id="ultra">ULTRA</button><button id="trocar-senha">Trocar senha</button>
  </div>
  <script>
    const b = new URLSearchParams(location.search).has('b');
    window.feitos = [];
    window.chrome = { webview: {
      postMessage: (m) => parent.postMessage({ de: b ? 'b' : 'a', m }, '*'),
      addEventListener: (_, f) => addEventListener('message', (e) => f({ data: e.data })),
    } };
    const chip = (pai, titulo, on) => {
      const e = document.createElement('button');
      e.className = 'auto-chip' + (on ? ' on' : ''); e.title = titulo; e.textContent = b ? '7' : '1.250';
      e.onclick = () => { e.classList.toggle('on'); feitos.push(titulo.split(' — ')[0]); };
      document.querySelector(pai).append(e);
    };
    chip('#auto-potion-opts', 'Small Potion', false);
    chip('#auto-potion-opts', b ? 'Great Potion — acabou' : 'Great Potion', false);
    chip('#auto-potion-opts', 'Ultra Potion', b);
    // A segunda conta tem outra lista de pokémon e outra ordem.
    for (const [id, nome] of b ? [[91, 'Onix'], [92, 'Pikachu']] : [[11, 'Pikachu'], [12, 'Mew']]) {
      const e = document.createElement('button');
      e.dataset.pk = id; e.textContent = nome + ' Nv ' + id; e.onclick = () => feitos.push('pk' + id);
      document.querySelector('#lista').append(e);
    }
    document.querySelector('#abrir').onclick = () => setTimeout(() => { // a janela demora, como as que esperam o servidor
      document.querySelector('#modal').hidden = false;
      document.querySelector('#modal').innerHTML = '<button data-slug="lago">Lago</button><button data-slug="gruta">Gruta</button>';
      for (const x of document.querySelectorAll('#modal button')) x.onclick = () => feitos.push(x.dataset.slug);
    }, b ? 600 : 0);
    for (const id of ['ultra', 'trocar-senha', 'soA', 'chat-enviar', 'entrar', 'confirmar-sim', 'confirmar-nao']) document.querySelector('#' + id).onclick = () => feitos.push(id);
    document.querySelector('#limiar').onchange = (e) => feitos.push('limiar' + e.target.value);
    if (b) document.querySelector('#soA').remove();
  </script>`;
const PAINEL = `<!doctype html><body style="margin:0">
  <iframe name="a" src="/conta" style="width:600px;height:500px;border:0;position:absolute;left:0;top:0"></iframe>
  <iframe name="b" src="/conta?b" style="width:600px;height:500px;border:0;position:absolute;left:620px;top:0"></iframe>
  <script>
    window.falhas = [];
    addEventListener('message', ({ data: { de, m } }) => {
      if (m.eco === 'falhou') falhas.push(m.rotulo);
      else frames[de === 'a' ? 'b' : 'a'].postMessage(m, '*');
    });
  </script>`;

async function abrir() {
  const servidor = createServer((req, res) =>
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(req.url.startsWith('/conta') ? CONTA : PAINEL));
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const perfil = await mkdtemp(join(tmpdir(), 'painel-eco-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
    '--remote-allow-origins=*', '--window-size=1300,700', `--user-data-dir=${perfil}`, `http://127.0.0.1:${servidor.address().port}/`]);
  const saiu = new Promise((ok) => chrome.on('exit', ok));
  const fechar = async () => {
    chrome.kill();
    await saiu;
    servidor.close();
    servidor.closeAllConnections();
    await rm(perfil, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 });
  };
  try {
    let alvo;
    for (let i = 0; i < 100 && !alvo; i++) {
      await espera(200);
      const porta = (await readFile(join(perfil, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
      if (porta) alvo = (await fetch(`http://127.0.0.1:${porta}/json`).then((r) => r.json())).find((t) => t.type === 'page');
    }
    const ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = erro; });
    const pendentes = new Map();
    let n = 0;
    ws.onmessage = ({ data }) => { const m = JSON.parse(data); pendentes.get(m.id)?.(m); };
    const cmd = (method, params = {}) => new Promise((ok) => {
      pendentes.set(++n, ok);
      ws.send(JSON.stringify({ id: n, method, params }));
    });
    const js = async (expression) => {
      const { result } = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
      return result.result.value;
    };
    for (let i = 0; i < 50 && !(await js("['a','b'].every((f) => frames[f]?.document?.readyState === 'complete' && frames[f].feitos)")); i++) await espera(100);
    const eco = await readFile(join(import.meta.dirname, '../web/eco.js'), 'utf8');
    for (const f of ['a', 'b']) await js(`frames.${f}.eval(${JSON.stringify(eco)}); 0`);
    const clicar = async (seletor, f = 'a') => {
      const [x, y] = await js(`(() => { const r = frames.${f}.document.querySelector(${JSON.stringify(seletor)}).getBoundingClientRect();
        return [r.x + r.width / 2 + ${f === 'b' ? 620 : 0}, r.y + r.height / 2]; })()`);
      for (const type of ['mousePressed', 'mouseReleased']) await cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      await espera(150);
    };
    return { js, cmd, clicar, fechar, feitos: (f) => js(`frames.${f}.feitos`), falhas: () => js('falhas') };
  } catch (e) {
    await fechar();
    throw e;
  }
}

test('eco repete o clique certo na outra conta e, na dúvida, não clica', async () => {
  const p = await abrir();
  try {
    // Itens com quantidades e textos diferentes em cada conta.
    await p.clicar('[title="Small Potion"]');
    await p.clicar('[title="Great Potion"]');
    assert.deepEqual(await p.feitos('b'), ['Small Potion', 'Great Potion']);

    await p.clicar('[title="Ultra Potion"]');
    assert.equal((await p.feitos('b')).length, 2, 'já estava ligado na outra: clicar desligaria');

    const revive = (f) => p.js(`frames.${f}.document.querySelector('#auto-revive').checked`);
    await p.clicar('#rotulo');
    assert.deepEqual([await revive('a'), await revive('b')], [true, true], 'clicar no texto não alterna duas vezes');

    await p.clicar('#limiar');
    assert.equal((await p.feitos('b')).at(-1), (await p.feitos('a')).at(-1), 'barra vai para o mesmo valor');

    // A janela da outra conta abre mais devagar: espera por ela, na ordem.
    await p.clicar('#abrir');
    await p.clicar('[data-slug="gruta"]');
    await espera(1000);
    assert.equal((await p.feitos('b')).at(-1), 'gruta');

    // Pokémon têm número próprio em cada conta: não há "o mesmo".
    const antes = (await p.feitos('b')).length;
    await p.clicar('[data-pk="11"]');
    await p.clicar('#soA');
    for (const s of ['#chat-enviar', '#entrar', '#confirmar-sim', '#trocar-senha']) await p.clicar(s);
    await p.clicar('#confirmar-nao');
    await p.clicar('#ultra');
    await espera(6500);
    assert.deepEqual((await p.feitos('a')).slice(-3), ['trocar-senha', 'confirmar-nao', 'ultra']);
    assert.deepEqual((await p.feitos('b')).slice(antes), ['confirmar-nao', 'ultra'], 'chat, login, senha e o "Sim" ficam só na conta clicada');
    assert.deepEqual(await p.falhas(), ['Pikachu Nv #', 'Só existe na primeira']);

    // Vale nos dois sentidos, e desligado para tudo.
    await p.clicar('[title="Small Potion"]', 'b');
    assert.equal((await p.feitos('a')).at(-1), 'Small Potion');
    await p.js("frames.a.postMessage({ eco: 'desligar' }, '*'); 0");
    await espera(100);
    const total = (await p.feitos('b')).length;
    await p.clicar('[title="Great Potion"]');
    assert.equal((await p.feitos('b')).length, total);
  } finally {
    await p.fechar();
  }
});
