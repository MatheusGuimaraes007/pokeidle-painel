// Rodar: node --test "src/PokeIdlePainel/tests/*.test.*"
// A aba Automático de verdade no Chrome invisível, com os preços atuais do pokeidle.io (precisa de internet).
import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirTela } from './tela.mjs';

const conta = (id, nome, auto) => ({ id, nome, auto });
const regra = (Kind, Id, Below, Buy) => ({ Kind, Id, Below, Buy, On: true });
const jogo = (id, estado) => ({
  tipo: 'jogo', conta: id, dados: JSON.stringify({
    t: 'welcome', hunts: [], tabelaTipos: {}, catalogoBolas: [
      { id: 1, nome: 'Poke <b>Ball</b>', priceGold: 5, compravel: true }, { id: 8, nome: 'Rara', priceGold: 0, compravel: false },
    ],
    estado: { cheio: true, nick: `Nick${id}`, level: 60, huntSlug: 'lago', pokemons: [], gold: 100_000, balls: { 1: 7 }, items: { 200: 3 }, ...estado },
  }),
});

test('mostra os itens da loja, compra o que falta e só na conta ligada', async () => {
  const { dom, enviados } = await abrirTela([
    { tipo: 'tela', tela: 'auto' },
    { tipo: 'contas', contas: [
      conta('a', 'Conta 1', { Restock: true, MinGold: 500, Rules: [regra('ball', 1, 50, 100), regra('item', 205, 5, 10)] }),
      conta('b', 'Conta 2', { Restock: false, MinGold: 0, Rules: [regra('ball', 1, 50, 100)] }),
    ] },
    jogo('a'), jogo('b'),
  ]);
  assert.deepEqual(enviados.filter((m) => m.tipo === 'comprar'), [{ tipo: 'comprar', conta: 'a', kind: 'ball', id: 1, qtd: 100 }],
    'uma compra por vez: a de revive espera a da bola chegar');
  assert.match(dom, /<section id="tela-hunt" hidden/);
  assert.doesNotMatch(dom, /<section id="tela-auto" hidden/);
  const linhas = [...dom.split('id="auto-linhas"')[1].split('</tbody>')[0].matchAll(/<tr.*?<\/tr>/gs)].map(([l]) => l);
  const bola = linhas.find((l) => l.includes('Poke '));
  assert.match(bola, /Poke &lt;b&gt;Ball/, 'texto vindo do jogo não vira HTML');
  assert.match(bola, />7<.*comprando/s);
  assert.ok(!linhas.some((l) => l.includes('Rara')), 'o que a loja não vende fica de fora');
  for (const nome of ['Small Potion', 'Hyper Potion', 'Revive', 'Max Revive']) {
    assert.ok(linhas.some((l) => l.includes(`>${nome}<`)), `${nome} vem do catálogo atual do jogo`);
  }
  assert.match(linhas.find((l) => l.includes('>Max Revive<')), />5\.000</, 'preço com o ajuste que o jogo aplica');
});

test('avisa o painel quando o jogo pede a verificação humana e não compra', async () => {
  const { enviados } = await abrirTela([
    { tipo: 'contas', contas: [conta('a', 'Conta 1', { Restock: true, MinGold: 0, Rules: [regra('ball', 1, 50, 100)] })] },
    jogo('a', { balls: { 1: 80 } }),
    { tipo: 'jogo', conta: 'a', dados: '{"t":"captcha.pedir"}' },
    { tipo: 'jogo', conta: 'a', dados: '{"t":"estado","estado":{"balls":{"1":2}}}' },
  ]);
  assert.equal(enviados.filter((m) => m.tipo === 'comprar').length, 0);
  const avisos = enviados.filter((m) => m.tipo === 'avisos');
  assert.equal(avisos.length, 1);
  assert.match(avisos[0].textos.join(), /verificação humana/);
});

test('mostra os avisos de uma conta mesmo com outra, ainda fora do jogo, escolhida', async () => {
  const { dom } = await abrirTela([
    { tipo: 'tela', tela: 'auto' },
    { tipo: 'contas', contas: [conta('a', 'Conta 1', null), conta('b', 'Conta 2', null)] },
    jogo('b'), { tipo: 'jogo', conta: 'b', dados: '{"t":"captcha.pedir"}' },
  ]);
  assert.match(dom, /Entre no jogo na aba da conta "Conta 1"/);
  assert.match(dom.split('id="auto-corpo"')[0], /<li>Conta 2: .*verificação humana/, 'fora da parte que fica escondida');
});

test('editar um campo salva a conta e copiar leva a mesma configuração para todas', async () => {
  const { enviados } = await abrirTela([
    { tipo: 'tela', tela: 'auto' },
    { tipo: 'contas', contas: [conta('a', 'Conta 1', null), conta('b', 'Conta 2', null)] },
    jogo('a', { balls: { 1: 500 } }), jogo('b', { balls: { 1: 500 } }),
  ], `
    const linha = [...document.querySelectorAll('#auto-linhas tr')].find((l) => l.textContent.includes('Poke '));
    const [ligar, abaixo, comprar] = linha.querySelectorAll('input');
    const muda = (campo, valor) => {
      if (campo.type === 'checkbox') campo.checked = valor; else campo.value = valor;
      campo.dispatchEvent(new Event('change', { bubbles: true }));
    };
    muda(abaixo, '50'); muda(comprar, '99999'); muda(ligar, true);
    muda(document.querySelector('#auto-ouro'), '2000');
    muda(document.querySelector('#auto-ligado'), true);
    document.querySelector('#auto-copiar').click();
  `);
  const salvos = enviados.filter((m) => m.tipo === 'config');
  const esperado = { Restock: true, MinGold: 2000, Rules: [{ Kind: 'ball', Id: 1, On: true, Below: 50, Buy: 9999 }] };
  assert.deepEqual(salvos.slice(-2), [{ tipo: 'config', conta: 'a', auto: esperado }, { tipo: 'config', conta: 'b', auto: esperado }]);
});
