// Teste de ponta a ponta: abre uma cópia do painel fora da tela, com uma pasta de dados própria, e confere abas, Hunt e login.
// Rodar (com o exe que quiser testar, que deve ter outro nome se o seu painel estiver aberto):
//   $env:PAINEL_EXE = "C:\caminho\PokeIdlePainelTeste.exe"; node --test src/PokeIdlePainel/tests/e2e/painel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
    estado: {
      cheio: true, nick: 'Falso', level: 60, activeId: 1, huntSlug: 'caverna',
      pokemons: [{ id: 1, speciesId: 25, nome: 'Pikachu', tipos: ['ELECTRIC'], level: 55, slot: 0, stats: iguais(110), ivs: iguais(16), maxHp: 1320 }],
    },
  },
  { t: 'estado', estado: { huntSlug: 'lago', pkParcial: [{ id: 1, level: 56 }] } },
];

async function servidorDeMentira() {
  const quadro = (texto) => {
    const b = Buffer.from(texto);
    const cabeca = b.length < 126 ? [0x81, b.length] : [0x81, 126, b.length >> 8, b.length & 255];
    return Buffer.concat([Buffer.from(cabeca), b]);
  };
  const s = createServer().on('upgrade', (req, socket) => {
    const chave = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.on('error', () => {});
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${chave}\r\n\r\n`);
    for (const m of MENSAGENS) socket.write(quadro(JSON.stringify(m)));
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return s;
}

// ---------- Teste ----------

const LER_LOGIN = "localStorage.teste_login + '|' + document.cookie.split('; ').find((c) => c.startsWith('teste_ck='))";
const lerLogins = async (contas) => (await Promise.all(contas.map((c) => c.js(LER_LOGIN)))).sort();

test('abas, Hunt e login depois de reabrir', { skip: !EXE && 'defina PAINEL_EXE' }, async (t) => {
  const raiz = await mkdtemp(join(tmpdir(), 'painel-e2e-'));
  const dados = join(raiz, 'PokeIdlePainel'); // o mesmo nome que a versão 1.0 usava dentro de %LOCALAPPDATA%
  await mkdir(dados);
  const servidor = await servidorDeMentira();
  const abrir = () => janela('-Acao', 'abrir', '-Exe', EXE, '-Dados', dados);
  let id;
  try {
    await writeFile(join(dados, 'painel.json'), JSON.stringify({
      Accounts: [1, 2, 3, 4].map((i) => ({ Id: `teste${i}`, Name: `Conta ${i}`, Muted: true })), Zoom: 0.5,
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
      await conta.js(`window.__ws = new WebSocket('ws://127.0.0.1:${servidor.address().port}'); 0`);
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

    await t.test('uma pasta nova traz as contas e os logins do painel antigo', async () => {
      const antes = ['0', '1', '2', '3'].map((i) => `conta${i}|teste_ck=${i}`);
      assert.equal(await janela('-Acao', 'fechar', '-Id', id), 'fechou');
      id = null;
      id = await janela('-Acao', 'abrir', '-Exe', EXE, '-Dados', join(raiz, 'nova'), '-AppDataAntigo', raiz);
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
