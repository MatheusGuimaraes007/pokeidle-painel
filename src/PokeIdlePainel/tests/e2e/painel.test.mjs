// Teste de ponta a ponta: abre uma cópia do painel fora da tela, com uma pasta de dados própria, e confere abas, Hunt e login.
// Rodar (com o exe que quiser testar, que deve ter outro nome se o seu painel estiver aberto):
//   $env:PAINEL_EXE = "C:\caminho\PokeIdlePainelTeste.exe"; node --test src/PokeIdlePainel/tests/e2e/painel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const EXE = process.env.PAINEL_EXE;
const PORTA_CDP = 9377;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function janela(...args) {
  const { stdout } = await promisify(execFile)('powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'janela.ps1'), ...args]);
  return stdout.trim();
}

/** Liga em uma página do WebView2 pela porta de depuração. */
async function pagina(alvo) {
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
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'erro na página');
    return result.result.value;
  };
  return { cmd, js, fechar: () => ws.close() };
}

async function conectar() {
  let alvos = [];
  for (let i = 0; i < 80 && alvos.length < 5; i++) {
    await espera(250);
    const lista = await fetch(`http://127.0.0.1:${PORTA_CDP}/json`).then((r) => r.json()).catch(() => []);
    alvos = lista.filter((t) => t.type === 'page' && t.url.startsWith('https://pokeidle.io/'));
  }
  assert.equal(alvos.length, 5, 'devem abrir 4 contas e a Hunt');
  const contas = [];
  let hunt;
  for (const t of alvos) {
    const p = await pagina(t);
    if (t.url.includes('__painel')) hunt = p;
    else contas.push(p);
  }
  for (const p of [...contas, hunt]) for (let i = 0; i < 80 && (await p.js('document.readyState')) !== 'complete'; i++) await espera(200);
  return { contas, hunt, fechar: () => [...contas, hunt].forEach((p) => p.fechar()) };
}

// ---------- Servidor de mentira que manda mensagens no formato do jogo ----------

const iguais = (v) => ({ hp: v, atk: v, def: v, spAtk: v, spDef: v, speed: v });
const hunts = [['lago', 'Lago', 129, 'Magikarp'], ['caverna', 'Caverna', 74, 'Geodude'], ['croconaw', 'Croconaw', 159, 'Croconaw']]
  .map(([slug, nome, pokeId, especie]) => ({ slug, nome, nivel: 20, especies: [{ pokeId, nome: especie, pontos: 16 }] }));
const MENSAGENS = [
  { t: 'sessao.renovada', token: 'SEGREDO-DE-TESTE' },
  {
    t: 'welcome', multHpSelvagem: 5, multDanoSelvagem: 1.8, ampliacaoHunt: 1.5, tiposBoost: [],
    tabelaTipos: { ELECTRIC: { WATER: 2, GROUND: 0 } }, hunts,
    catalogoBolas: [{ id: 1, nome: 'Poke Ball', compravel: true, priceGold: 10 }],
    estado: {
      cheio: true, gold: 5000, balls: { 1: 10 }, items: {}, nick: 'Falso', level: 60, activeId: 1, huntSlug: 'caverna',
      pokemons: [{ id: 1, speciesId: 25, nome: 'Pikachu', tipos: ['ELECTRIC'], level: 55, slot: 0, stats: iguais(110), ivs: iguais(16), maxHp: 1320 }],
    },
  },
  { t: 'estado', estado: { huntSlug: 'lago', pkParcial: [{ id: 1, level: 56 }] } },
];

/** Faz o papel do jogo (WebSocket, com loja) e do GitHub (HTTP, com uma "versão 9.0.0" que é o próprio exe testado). */
async function servidorDeMentira() {
  const quadro = (texto) => {
    const b = Buffer.from(texto);
    const cabeca = b.length < 126 ? [0x81, b.length] : [0x81, 126, b.length >> 8, b.length & 255];
    return Buffer.concat([Buffer.from(cabeca), b]);
  };
  // Mensagens curtas do navegador: um quadro só, com máscara.
  const lerQuadro = (b) => ((b[0] & 15) === 1 ? Buffer.from(b.subarray(6, 6 + (b[1] & 127))).map((x, i) => x ^ b[2 + (i % 4)]).toString() : null);
  const programa = await readFile(EXE);
  const compras = [];
  const s = createServer((req, res) => {
    if (req.url === '/novo.exe') return res.writeHead(200, { 'content-length': programa.length }).end(programa);
    const digest = `sha256:${createHash('sha256').update(programa).digest('hex')}`;
    return res.end(JSON.stringify({ tag_name: 'v9.0.0', assets: [{ name: 'PokeIdlePainel.exe', browser_download_url: `${s.url}novo.exe`, digest }] }));
  }).on('upgrade', (req, socket) => {
    const chave = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.on('error', () => {});
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${chave}\r\n\r\n`);
    s.mandar = (m) => socket.write(quadro(JSON.stringify(m)));
    MENSAGENS.forEach(s.mandar);
    socket.on('data', (b) => {
      const texto = lerQuadro(b);
      if (!texto) return;
      compras.push(JSON.parse(texto));
      s.mandar({ t: 'estado', estado: { gold: 4000, balls: { 1: 110 } } });
    });
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return Object.assign(s, { compras, url: `http://127.0.0.1:${s.address().port}/` });
}

async function ate(condicao, segundos, erro) {
  for (let i = 0; i < segundos * 4; i++) {
    if (await condicao()) return;
    await espera(250);
  }
  assert.fail(erro);
}

// ---------- Teste ----------

const LER_LOGIN = "localStorage.teste_login + '|' + document.cookie.split('; ').find((c) => c.startsWith('teste_ck='))";
const lerLogins = async (contas) => (await Promise.all(contas.map((c) => c.js(LER_LOGIN)))).sort();

test('abas, Hunt e login depois de reabrir', { skip: !EXE && 'defina PAINEL_EXE' }, async (t) => {
  const raiz = await mkdtemp(join(tmpdir(), 'painel-e2e-'));
  const dados = join(raiz, 'PokeIdlePainel'); // o mesmo nome que a versão 1.0 usava dentro de %LOCALAPPDATA%
  await mkdir(dados);
  const servidor = await servidorDeMentira();
  const exe = join(raiz, 'PainelDeTeste.exe'); // cópia: o teste de atualização troca o arquivo
  const abrir = () => janela('-Acao', 'abrir', '-Exe', exe, '-Dados', dados, '-Atualizacao', servidor.url);
  const clicar = (nome) => janela('-Acao', 'clicar', '-Id', id, '-Nome', nome);
  let id;
  try {
    await copyFile(EXE, exe);
    const Automation = { Restock: true, MinGold: 100, Rules: [{ Kind: 'ball', Id: 1, On: true, Below: 50, Buy: 100 }] };
    await writeFile(join(dados, 'painel.json'), JSON.stringify({
      Accounts: [1, 2, 3, 4].map((i) => ({ Id: `teste${i}`, Name: `Conta ${i}`, Muted: true, Automation })), Zoom: 0.5,
    }));
    id = await abrir();
    let p = await conectar();

    await t.test('abre direto no jogo', async () => {
      for (const c of p.contas) assert.equal(await c.js('location.pathname'), '/app');
    });

    for (const c of p.contas) await c.js('window.__marca = true; window.__tiques = 0; setInterval(() => window.__tiques++, 100); 0');
    const larguras = () => Promise.all(p.contas.map((c) => c.js('Math.round(innerWidth * devicePixelRatio)')));

    await t.test('Ver todas mostra a grade e Tela 1 a 4 mostra uma conta no painel inteiro', async () => {
      const grade = await larguras();
      assert.ok(Math.max(...grade) - Math.min(...grade) <= 2, `grade: ${grade}`);
      const abertas = new Set();
      for (let n = 1; n <= 4; n++) {
        await janela('-Acao', 'clicar', '-Id', id, '-Nome', `Tela ${n}*`);
        let cheias = [];
        for (let i = 0; i < 25 && (cheias.length !== 1 || abertas.has(cheias[0][1])); i++) {
          await espera(200);
          cheias = (await larguras()).map((l, k) => [l, k]).filter(([l]) => l > grade[0] * 1.8);
        }
        assert.equal(cheias.length, 1, `Tela ${n}`);
        abertas.add(cheias[0][1]);
      }
      assert.equal(abertas.size, 4, 'cada aba abre uma conta diferente');
      await janela('-Acao', 'clicar', '-Id', id, '-Nome', 'Ver todas');
      let volta = [];
      for (let i = 0; i < 25 && volta.join() !== grade.join(); i++) {
        await espera(200);
        volta = await larguras();
      }
      assert.deepEqual(volta, grade, 'Ver todas volta para a grade');
    });

    await t.test('Vertical, Horizontal e Grade mudam a divisão de Ver todas', async () => {
      // outerWidth, e não innerWidth: a página do jogo se encolhe para caber quando a tela é estreita ou baixa.
      const formato = () => p.contas[0].js('[outerWidth, outerHeight]');
      const [l, a] = await formato();
      const perto = (x, y) => Math.abs(x - y) < 40;
      for (const [nome, largura, altura] of [['Vertical', l / 2, a * 2], ['Horizontal', l * 2, a / 2], ['Grade', l, a]]) {
        await clicar(nome);
        let agora;
        for (let i = 0; i < 25 && !(agora && perto(agora[0], largura) && perto(agora[1], altura)); i++) {
          await espera(200);
          agora = await formato();
        }
        assert.ok(perto(agora[0], largura) && perto(agora[1], altura), `${nome}: ${agora}, esperado ${[largura, altura]}`);
      }
    });

    await t.test('o Eco repete o clique nas outras contas só enquanto está ligado', async () => {
      for (const c of p.contas) {
        await c.js(`(() => {
          const b = Object.assign(document.createElement('button'), { id: 'teste-eco', textContent: 'Teste' });
          b.style = 'position:fixed;left:0;top:0;width:80px;height:80px;z-index:2147483647';
          window.__cliques = 0;
          b.onclick = () => window.__cliques++;
          document.body.append(b);
        })()`);
      }
      const clique = async () => {
        for (const type of ['mousePressed', 'mouseReleased']) {
          await p.contas[0].cmd('Input.dispatchMouseEvent', { type, x: 20, y: 20, button: 'left', clickCount: 1 });
        }
      };
      const cliques = () => Promise.all(p.contas.map((c) => c.js('window.__cliques')));
      await clique();
      await espera(1000);
      assert.deepEqual(await cliques(), [1, 0, 0, 0], 'começa desligado');
      await clicar('Eco: desligado');
      await espera(1000);
      await clique();
      await ate(async () => (await cliques()).join() === '2,1,1,1', 6, 'ligado repete uma vez em cada');
      await clicar('Eco: LIGADO');
      await espera(500);
      await clique();
      await espera(1000);
      assert.deepEqual(await cliques(), [3, 1, 1, 1], 'desligado para');
      for (const c of p.contas) await c.js("document.querySelector('#teste-eco').remove()");
    });

    await t.test('as contas de trás continuam rodando em velocidade normal', async () => {
      const tiques = () => Promise.all(p.contas.map((c) => c.js('window.__tiques')));
      const antes = await tiques();
      await espera(3000);
      const depois = await tiques();
      depois.forEach((d, i) => assert.ok(d - antes[i] >= 24, `conta ${i}: ${d - antes[i]} de 30`));
      for (const c of p.contas) assert.equal(await c.js('document.visibilityState'), 'visible');
    });

    await t.test('a Hunt recebe as mensagens da conta, menos o token da sessão', async () => {
      const [conta] = p.contas;
      await conta.cmd('Page.enable');
      await conta.cmd('Page.setBypassCSP', { enabled: true }); // só para esta página aceitar o servidor de mentira
      await conta.cmd('Page.reload');
      await espera(2000);
      // O painel só compra pela conexão do pokeidle.io: esta finge ser ela.
      await conta.js(`window.__ws = new WebSocket('ws://127.0.0.1:${servidor.address().port}');
        Object.defineProperty(window.__ws, 'url', { value: 'wss://pokeidle.io/' }); 0`);
      await janela('-Acao', 'clicar', '-Id', id, '-Nome', 'Hunt');
      let texto = '';
      for (let i = 0; i < 40 && !texto.includes('Em campo: Pikachu Nv 56'); i++) {
        await espera(250);
        texto = await p.hunt.js(`(() => {
          const s = document.querySelector('#conta');
          const falsa = [...s.options].find((o) => o.text.includes('Falso'));
          if (falsa && s.value !== falsa.value) { s.value = falsa.value; s.dispatchEvent(new Event('change')); }
          return document.body.innerText;
        })()`);
      }
      assert.match(texto, /Em campo: Pikachu Nv 56/);
      const linhas = await p.hunt.js("[...document.querySelectorAll('#linhas tr')].map((r) => r.innerText.replace(/\\s+/g, ' '))");
      assert.equal(linhas.length, 3);
      assert.match(linhas[0], /Lago.*melhor.*você está aqui/);
      assert.ok(!(await p.hunt.js('document.documentElement.outerHTML + JSON.stringify(localStorage)')).includes('SEGREDO'));
      if (process.env.PAINEL_FOTO) {
        const { result } = await p.hunt.cmd('Page.captureScreenshot', { format: 'png' });
        await writeFile(process.env.PAINEL_FOTO, Buffer.from(result.data, 'base64'));
      }
      const filtrar = (id) => p.hunt.js(`(() => {
        const s = document.querySelector('#regiao');
        s.value = '${id}';
        s.dispatchEvent(new Event('change'));
        return [...document.querySelectorAll('#linhas tr')].map((r) => r.innerText.replace(/\\s+/g, ' '));
      })()`);
      const johto = await filtrar('johto');
      assert.equal(johto.length, 1);
      assert.match(johto[0], /Croconaw.*Johto/);
      assert.equal((await filtrar('')).length, 3);
      for (const c of p.contas.slice(1)) assert.equal(await c.js('window.__marca'), true, 'trocar de aba não recarrega');
    });

    await t.test('compra o que falta, uma vez só, mesmo com outra aba aberta', async () => {
      const pedido = { t: 'shop.buy', kind: 'ball', id: 1, qty: 100 };
      await ate(() => servidor.compras.length > 0, 15, 'tinha 10 bolas, abaixo de 50');
      assert.deepEqual(servidor.compras, [pedido]);
      await clicar('Ver todas');
      await espera(7000);
      servidor.mandar({ t: 'estado', estado: { balls: { 1: 80 } } });
      await espera(3000);
      assert.equal(servidor.compras.length, 1, '80 não está abaixo de 50');
      servidor.mandar({ t: 'estado', estado: { balls: { 1: 49 } } });
      await ate(() => servidor.compras.length > 1, 20, 'comprar com a aba Automático fechada');
      servidor.mandar({ t: 'captcha.pedir' });
      servidor.mandar({ t: 'estado', estado: { balls: { 1: 0 } } });
      await clicar('*Automático');
      await ate(async () => /verificação humana/.test(await p.hunt.js('document.body.innerText')), 15, 'avisa da verificação');
      await espera(7000);
      assert.deepEqual(servidor.compras, [pedido, pedido], 'não compra enquanto o jogo espera a verificação');
      assert.match(await janela('-Acao', 'listar', '-Id', id), /⚠ Automático|\? Autom/);
      if (process.env.PAINEL_FOTO) {
        const { result } = await p.hunt.cmd('Page.captureScreenshot', { format: 'png' });
        await writeFile(process.env.PAINEL_FOTO.replace(/\.png$/, '-auto.png'), Buffer.from(result.data, 'base64'));
      }
      await clicar('Hunt');
    });

    await t.test('o login gravado continua depois de fechar e abrir', async () => {
      // As mesmas áreas em que o jogo guarda a sessão; fecha logo em seguida, sem dar tempo extra para gravar.
      for (const [i, c] of p.contas.entries()) {
        await c.js(`localStorage.teste_login = 'conta${i}'; document.cookie = 'teste_ck=${i}; max-age=99999; path=/; secure'; 0`);
      }
      const antes = await lerLogins(p.contas);
      assert.equal(new Set(antes).size, 4, 'cada conta guarda o seu');
      p.fechar();
      assert.equal(await janela('-Acao', 'fechar', '-Id', id), 'fechou');
      id = null;
      assert.equal(JSON.parse(await readFile(join(dados, 'painel.json'), 'utf8')).SelectedTab, 5, 'lembra a aba');

      id = await abrir();
      p = await conectar();
      assert.deepEqual(await lerLogins(p.contas), antes);
      p.fechar();
    });

    await t.test('atualizar troca o programa, reabre e mantém os logins', async () => {
      await ate(async () => /Atualizar para 9/.test(await janela('-Acao', 'listar', '-Id', id)), 20, 'mostra o botão');
      await clicar('Atualizar para*');
      id = await janela('-Acao', 'reaberto', '-Id', id, '-Exe', exe);
      p = await conectar();
      assert.deepEqual(await lerLogins(p.contas), ['0', '1', '2', '3'].map((i) => `conta${i}|teste_ck=${i}`));
      assert.ok(!(await readdir(raiz)).includes('PainelDeTeste.exe.novo'), 'o arquivo baixado virou o programa');
      p.fechar();
    });

    await t.test('uma pasta nova traz as contas e os logins do painel antigo', async () => {
      const antes = ['0', '1', '2', '3'].map((i) => `conta${i}|teste_ck=${i}`);
      assert.equal(await janela('-Acao', 'fechar', '-Id', id), 'fechou');
      id = null;
      id = await janela('-Acao', 'abrir', '-Exe', exe, '-Dados', join(raiz, 'nova'), '-AppDataAntigo', raiz);
      p = await conectar();
      assert.deepEqual(await lerLogins(p.contas), antes);
      p.fechar();
    });
  } finally {
    if (id) await janela('-Acao', 'fechar', '-Id', id);
    servidor.close();
    servidor.closeAllConnections();
    await rm(raiz, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 });
  }
});
