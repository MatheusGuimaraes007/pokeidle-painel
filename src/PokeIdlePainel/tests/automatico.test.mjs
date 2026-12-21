// Rodar: node --test "src/PokeIdlePainel/tests/*.test.*"
import test from 'node:test';
import assert from 'node:assert/strict';
import { avisos, estadoNovo, observar, produtos, proximaCompra, situacao } from '../web/automatico.mjs';

const lista = produtos(
  { bolas: [
    { id: 2, nome: 'Great Ball', priceGold: 20, compravel: true },
    { id: 1, nome: 'Poke Ball', priceGold: 5, compravel: true },
    { id: 9, nome: 'Beast Ball', priceGold: 0, compravel: false },
  ] },
  [
    { id: 200, name: 'Small Potion', category: 'heal', npcPrice: 50 },
    { id: 205, name: 'Revive', category: 'revive', npcPrice: 600 },
    { id: 207, name: 'Medicine', category: 'heal', npcPrice: 0 },
    { id: 300, name: 'Pedra', category: 'stone', npcPrice: 10 },
  ],
);
const regra = (Kind, Id, Below, Buy, On = true) => ({ Kind, Id, Below, Buy, On });
const cfg = (Rules, extra = {}) => ({ Restock: true, MinGold: 0, Rules, ...extra });
const eu = (extra = {}) => ({ gold: 10_000, balls: { 1: 10 }, items: { 200: 3 }, huntSlug: 'lago', ...extra });
const bola = cfg([regra('ball', 1, 50, 100)]);

test('lista só o que a loja vende por ouro, em grupos e do mais barato ao mais caro', () => {
  assert.deepEqual(lista.map((p) => [p.grupo, p.tipo, p.id, p.preco]), [
    ['Pokébolas', 'ball', 1, 5], ['Pokébolas', 'ball', 2, 20], ['Poções', 'item', 200, 50], ['Revives', 'item', 205, 600],
  ]);
});

test('compra Y quando tem menos de X, e não compra com X ou mais', () => {
  assert.deepEqual(proximaCompra(estadoNovo(), eu(), lista, bola, 0), { tipo: 'ball', id: 1, qtd: 100 });
  assert.equal(proximaCompra(estadoNovo(), eu({ balls: { 1: 50 } }), lista, bola, 0), null);
  assert.equal(proximaCompra(estadoNovo(), eu({ balls: { 1: 49 } }), lista, bola, 0).qtd, 100);
  assert.deepEqual(proximaCompra(estadoNovo(), eu(), lista, cfg([regra('item', 205, 1, 5)]), 0), { tipo: 'item', id: 205, qtd: 5 },
    'item que nunca teve conta como zero');
});

test('desligado, regra desligada, valores vazios ou item fora da loja: não compra', () => {
  for (const c of [
    { ...bola, Restock: false }, cfg([regra('ball', 1, 50, 100, false)]), cfg([regra('ball', 1, 0, 100)]),
    cfg([regra('ball', 1, 50, 0)]), cfg([regra('ball', 9, 50, 100)]), undefined,
  ]) assert.equal(proximaCompra(estadoNovo(), eu(), lista, c, 0), null);
});

test('sem saber o estoque ou o ouro, não compra', () => {
  for (const e of [null, eu({ balls: undefined }), eu({ gold: undefined })]) {
    assert.equal(proximaCompra(estadoNovo(), e, lista, bola, 0), null);
  }
});

test('nunca passa do ouro mínimo: compra só o que cabe, ou nada', () => {
  assert.equal(proximaCompra(estadoNovo(), eu({ gold: 1200 }), lista, { ...bola, MinGold: 1000 }, 0).qtd, 40);
  assert.equal(proximaCompra(estadoNovo(), eu({ gold: 1004 }), lista, { ...bola, MinGold: 1000 }, 0), null);
  assert.match(situacao(estadoNovo(), eu({ gold: 1004 }), lista[0], bola.Rules[0], { ...bola, MinGold: 1000 }, 0), /ouro/);
});

const comprar = (a, e, c, agora) => {
  const compra = proximaCompra(a, e, lista, c, agora);
  if (compra) Object.assign(a, { pendente: { ...compra, em: agora, tinha: 10 }, ultimaCompra: agora });
  return compra;
};

test('espera a compra aparecer na mochila antes de comprar de novo', () => {
  const a = estadoNovo();
  assert.ok(comprar(a, eu(), bola, 0));
  assert.equal(comprar(a, eu(), bola, 5000), null, 'ainda não chegou');
  observar(a, eu({ balls: { 1: 109 } }), { t: 'estado' }, 6000);
  assert.equal(a.pendente, null);
  assert.equal(a.historico.length, 1);
  assert.ok(comprar(a, eu({ balls: { 1: 20 } }), bola, 10_000), 'gastou e pode comprar outra vez');
});

test('se o jogo não confirma, espera cada vez mais em vez de insistir', () => {
  const a = estadoNovo();
  comprar(a, eu(), bola, 0);
  observar(a, eu(), { t: 'erro', msg: 'Mochila cheia' }, 1000);
  observar(a, eu(), { t: 'estado' }, 20_000);
  assert.equal(a.pendente, null);
  assert.equal(comprar(a, eu(), bola, 60_000), null);
  assert.match(situacao(a, eu(), lista[0], bola.Rules[0], bola, 60_000), /Mochila cheia/);
  assert.ok(comprar(a, eu(), bola, 81_000));
  observar(a, eu(), { t: 'estado' }, 102_000);
  assert.equal(comprar(a, eu(), bola, 102_000 + 90_000), null, 'a segunda espera é maior');
  assert.ok(comprar(a, eu(), bola, 102_000 + 121_000));
});

test('com a verificação humana aberta não compra e avisa; volta quando for respondida', () => {
  const a = estadoNovo();
  observar(a, eu(), { t: 'captcha.pedir' }, 0);
  assert.equal(proximaCompra(a, eu(), lista, bola, 0), null);
  assert.match(avisos(a, eu(), lista, bola, 0).join(), /verificação/);
  observar(a, eu(), { t: 'captcha.ok' }, 1000);
  assert.ok(proximaCompra(a, eu(), lista, bola, 1000));
  assert.deepEqual(avisos(a, eu(), lista, bola, 1000), []);
});

test('avisa conta desconectada, sem itens, parada fora de hunt e sem ouro', () => {
  const a = estadoNovo();
  observar(a, eu(), { t: 'painel.caiu' }, 0);
  assert.deepEqual(avisos(a, eu(), lista, bola, 30_000), [], 'reconexão rápida não incomoda');
  assert.match(avisos(a, eu(), lista, bola, 61_000).join(), /desconectada/);
  assert.equal(proximaCompra(a, eu(), lista, bola, 1000), null, 'desconectada não compra');
  observar(a, eu(), { t: 'welcome' }, 70_000);
  assert.deepEqual(avisos(a, eu(), lista, bola, 200_000), []);

  observar(a, eu(), { t: 'batalha', ev: [{ k: 'autoHuntSemItens' }] }, 200_000);
  assert.match(avisos(a, eu(), lista, bola, 200_000).join(), /poção/);
  observar(a, eu(), { t: 'batalha', ev: [{ k: 'hunt' }] }, 201_000);
  assert.deepEqual(avisos(a, eu(), lista, bola, 201_000), []);

  const parada = eu({ noCentro: true });
  observar(a, parada, { t: 'estado' }, 300_000);
  assert.deepEqual(avisos(a, parada, lista, bola, 310_000), []);
  assert.match(avisos(a, parada, lista, bola, 601_000).join(), /fora de hunt/);
  observar(a, eu(), { t: 'estado' }, 602_000);
  assert.deepEqual(avisos(a, eu(), lista, bola, 9_000_000), []);

  assert.match(avisos(a, eu({ gold: 0 }), lista, bola, 0).join(), /ouro.*Poke Ball/);
});
