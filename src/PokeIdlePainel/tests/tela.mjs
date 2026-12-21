// Abre a página do painel (web/) no Chrome invisível, para os testes.
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';

const CHROME = `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`;
const WEB = join(import.meta.dirname, '../web');
const TIPO = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript' };

/**
 * Abre a tela, entrega as mensagens do painel e devolve o HTML final e o que a página mandou de volta.
 * `acao` roda na página um pouco depois, como se fosse a pessoa usando.
 */
export async function abrirTela(mensagens, acao = '') {
  const servidor = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    try {
      if (pathname.startsWith('/__painel/')) {
        const arquivo = pathname.slice('/__painel/'.length);
        let corpo = await readFile(join(WEB, arquivo), 'utf8');
        if (arquivo === 'hunt.html') {
          corpo = corpo.replace('<head>', `<head><script>
            const ouvintes = [];
            const enviados = [];
            setTimeout(() => { ${acao} }, 9000);
            setTimeout(() => { document.documentElement.dataset.enviados = JSON.stringify(enviados); }, 12000);
            window.chrome = { webview: {
              addEventListener: (_, f) => ouvintes.push(f),
              postMessage: (m) => { if (m !== 'pronto') enviados.push(structuredClone(m)); else for (const data of ${JSON.stringify(mensagens).replaceAll('<', '\\u003c')}) for (const f of ouvintes) f({ data }); },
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
    const enviados = stdout.match(/data-enviados="([^"]*)"/)?.[1] ?? '[]';
    const texto = enviados.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
    return { dom: stdout, enviados: JSON.parse(texto) };
  } finally {
    servidor.close();
    servidor.closeAllConnections();
    await rm(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}
