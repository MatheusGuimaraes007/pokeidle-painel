// Rodar: node --test "src/PokeIdlePainel/tests/*.test.*"
// Abre a tela de Hunt de verdade no Chrome invisível, com os módulos e o catálogo atuais do pokeidle.io (precisa de internet).
// Também avisa quando uma atualização do jogo muda algo de que a tela depende.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';

const CHROME = `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`;
const WEB = join(import.meta.dirname, '../web');
const TIPO = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript' };

const stats = (v) => ({ hp: v, atk: v, def: v, spAtk: v, spDef: v, speed: v });
const ivs = { hp: 16, atk: 16, def: 16, spAtk: 16, spDef: 16, speed: 16 };
const pk = (id, speciesId, nome, tipos, level, slot) => ({ id, speciesId, nome, tipos, level, slot, stats: stats(level * 2), ivs, maxHp: level * 24 });
const hunt = (slug, nome, nivel, pokeId, especie) => ({ slug, nome, nivel, especies: [{ pokeId, nome: especie, pontos: 16 }] });

const MENSAGENS = [
  { tipo: 'contas', contas: [{ id: 'a', nome: 'Conta 1' }, { id: 'b', nome: 'Conta 2' }] },
  {
    tipo: 'jogo', conta: 'a', dados: JSON.stringify({
      t: 'welcome', multHpSelvagem: 5, multDanoSelvagem: 1.8, ampliacaoHunt: 1.5, tiposBoost: [],
      tabelaTipos: { ELECTRIC: { WATER: 2, GROUND: 0 } },
      hunts: [
        hunt('lago', 'Lago <b>teste</b>', 20, 129, 'Magikarp'),
        hunt('caverna', 'Caverna', 20, 74, 'Geodude'),
        hunt('croconaw', 'Croconaw', 20, 159, 'Croconaw'),
        hunt('longe', 'Longe', 9000, 129, 'Magikarp'),
      ],
      estado: {
        cheio: true, nick: 'Teste', level: 60, activeId: 1, huntSlug: 'caverna',
        pokemons: [pk(1, 25, 'Pikachu', ['ELECTRIC'], 55, 0), pk(2, 4, 'Charmander', ['FIRE'], 30, 1)],
      },
    }),
  },
];

async function abrirTela(mensagens) {
  const servidor = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    try {
      if (pathname.startsWith('/__painel/')) {
        const arquivo = pathname.slice('/__painel/'.length);
        let corpo = await readFile(join(WEB, arquivo), 'utf8');
        if (arquivo === 'hunt.html') {
          corpo = corpo.replace('<head>', `<head><script>
            const ouvintes = [];
            window.chrome = { webview: {
              addEventListener: (_, f) => ouvintes.push(f),
              postMessage: () => { for (const data of ${JSON.stringify(mensagens).replaceAll('<', '\\u003c')}) for (const f of ouvintes) f({ data }); },
            } };</script>`);
        }
        return res.writeHead(200, { 'content-type': TIPO[extname(arquivo)] }).end(corpo);
      }
      const r = await fetch(`https://pokeidle.io${pathname}`);
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'text/plain' }).end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      res.writeHead(500).end(String(e));
    }
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const perfil = await mkdtemp(join(tmpdir(), 'painel-hunt-'));
  try {
    const { stdout } = await promisify(execFile)(CHROME, [
      '--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${perfil}`, '--virtual-time-budget=15000',
      '--dump-dom', `http://127.0.0.1:${servidor.address().port}/__painel/hunt.html`,
    ], { timeout: 60_000, maxBuffer: 1 << 26 });
    return stdout;
  } finally {
    servidor.close();
    servidor.closeAllConnections();
    await rm(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

const linhas = (dom) => [...dom.split('<tbody')[1].matchAll(/<tr(?: class="([^"]*)")?>(.*?)<\/tr>/gs)]
  .map(([, classe = '', html]) => ({ classe, html }));

test('monta o ranking com as regras atuais do jogo', async () => {
  const dom = await abrirTela(MENSAGENS);
  assert.match(dom, /<p id="aviso"><\/p>/, dom.match(/<p id="aviso">.*?<\/p>/s)?.[0]);
  const l = linhas(dom);
  assert.equal(l.length, 3, 'a hunt acima do nível do treinador fica escondida');
  assert.match(l[0].html, /Lago/);
  assert.match(l[0].classe, /melhor/);
  assert.match(l[0].html, /Água/);
  assert.ok(!l[0].html.includes('<b>teste</b>'), 'texto vindo do jogo não vira HTML');
  assert.match(l.find((x) => x.html.includes('Caverna')).html, /você está aqui/);
  assert.match(l[0].html, /<td class="">Kanto<\/td>|<td>Kanto<\/td>/);
  assert.match(l.find((x) => x.html.includes('Croconaw')).html, />Johto<\/td>/, 'região vem do mapa atual do jogo');
  assert.match(dom, /<option value="johto">Johto<\/option>/);
  assert.match(dom, /Em campo: Pikachu Nv 55/);
  assert.match(dom, /Equipe: Charmander Nv 30/);
  assert.match(dom, /Conta 1 \(Teste\)/);
});

test('sem login, diz em qual conta entrar', async () => {
  const dom = await abrirTela(MENSAGENS.slice(0, 1));
  assert.match(dom, /Entre no jogo na aba da conta "Conta 1"/);
});
