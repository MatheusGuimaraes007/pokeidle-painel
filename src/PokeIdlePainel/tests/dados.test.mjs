// Rodar: node --test "src/PokeIdlePainel/tests/*.test.*"
import test from 'node:test';
import assert from 'node:assert/strict';
import { abatesMedidos, calcular, contaNova, receber, regiaoDaHunt } from '../web/dados.mjs';

const especie = (pokeId, name, type1) => ({
  pokeId, name, type1, type2: null,
  baseHp: 40, baseAtk: 40, baseDef: 40, baseSpAtk: 40, baseSpDef: 40, baseSpeed: 40,
  attacks: [
    { name: 'Base', power: 60, type: type1, category: 'SPECIAL', cooldownMs: 10_000, learnLevel: 1 },
    { name: 'Tardio', power: 600, type: type1, category: 'SPECIAL', cooldownMs: 60_000, learnLevel: 90 },
  ],
});

// Substitui os módulos do jogo por versões mínimas com o mesmo contrato.
const jogo = {
  especies: new Map([[25, especie(25, 'Pikachu', 'ELECTRIC')], [7, especie(7, 'Squirtle', 'WATER')], [74, especie(74, 'Geodude', 'GROUND')]]),
  multLendario: () => 1,
  areaNoMapa: new Map([['croconaw', 'kanto'], ['raichu', 'kanto'], ['riolu', 'orre'], ['brave_arcanine', 'outland'], ['trocada', 'orre']]),
  semDex: (id) => id >= 5000,
  delta: { criarMescladorDeEstado: () => { let e = {}; return (p) => (e = { ...e, ...p }); } },
  tipo: { efetividade: (a, d1, d2, tabela) => tabela[a]?.[d1] ?? 1 },
  recarga: { cooldownGolpeComSpeed: (cd) => cd },
  tm: { golpeTmElemental: (type) => ({ name: `Z-Move ${type}`, power: 2800, type, category: 'SPECIAL', cooldownMs: 60_000 }) },
  analise: {
    bonusLootPct: () => 0, multXpTreinador: () => 1, multXpPokemon: () => 1,
    mediaPorKill: (h) => ({ xp: h.nivel, gold: 2 }),
  },
};
const pikachu = {
  id: 1, speciesId: 25, nome: 'Pikachu', level: 50, tipos: ['ELECTRIC'], ivs: { speed: 0 }, maxHp: 2400,
  stats: { hp: 200, atk: 200, def: 200, spAtk: 200, spDef: 200 },
};
const welcome = {
  t: 'welcome', multHpSelvagem: 5, multDanoSelvagem: 1.8, ampliacaoHunt: 1.5,
  tabelaTipos: { ELECTRIC: { WATER: 2, GROUND: 0 } }, tiposBoost: [],
  hunts: [
    { slug: 'lago', nome: 'Lago', nivel: 10, especies: [{ pokeId: 7, nome: 'Squirtle', pontos: 10 }] },
    { slug: 'gruta', nome: 'Gruta', nivel: 10, especies: [{ pokeId: 74, nome: 'Geodude', pontos: 10 }] },
    { slug: 'nova', nome: 'Nova', nivel: 10, especies: [{ pokeId: 9999, nome: 'Desconhecido', pontos: 10 }] },
  ],
  estado: { level: 30, activeId: 1, huntSlug: 'lago', pokemons: [pikachu], bonusXp: { tr: 2, pk: 3, partes: [] } },
};
const entrar = (agora = 0) => {
  const c = contaNova('Conta 1');
  receber(c, structuredClone(welcome), jogo, agora);
  return c;
};
const opcoes = { alvos: 1, pocao: true };

test('sem welcome a conta não tem dados e ignora estado e batalha soltos', () => {
  const c = contaNova('Conta 1');
  receber(c, { t: 'estado', estado: { level: 5 } }, jogo, 0);
  receber(c, { t: 'batalha', ev: [{ k: 'morte', quem: 'selvagem' }] }, jogo, 0);
  assert.equal(c.eu, null);
  assert.equal(abatesMedidos(c, 600_000), null);
});

test('hunt com vantagem rende, hunt imune não rende, espécie desconhecida fica de fora', () => {
  const linhas = calcular(jogo, entrar(), pikachu, opcoes, 0);
  const por = Object.fromEntries(linhas.map((l) => [l.h.slug, l]));
  assert.deepEqual(Object.keys(por), ['lago', 'gruta']);
  assert.ok(por.lago.abates > 0);
  assert.equal(por.gruta.abates, 0);
});

test('região segue o mapa do jogo', () => {
  const regiao = (slug, pokeId, nivel, extra) => regiaoDaHunt({ slug, nivel, especies: [{ pokeId, pontos: 10 }], ...extra }, jogo).nome;
  assert.equal(regiao('raichu', 26, 80), 'Kanto');
  assert.equal(regiao('croconaw', 159, 20), 'Johto', 'vale a geração do pokémon, não o nível');
  assert.equal(regiao('riolu', 447, 1000), 'Sinnoh');
  assert.equal(regiao('brave_arcanine', 2059, 300), 'Outland');
  assert.equal(regiao('nova', 25, 700, { regiao: 'galar' }), 'Galar', 'o que o servidor declara vem primeiro');
  assert.equal(regiao('sem_mapa', 25, 600), 'Hoenn', 'sem marcador, usa o nível em que a região abre, como o jogo');
  assert.equal(regiao('trocada', 25, 1200), 'Sinnoh', 'espécie que não combina com a área do mapa cai no nível');
});

test('região conta a espécie com mais pontos', () => {
  const h = { slug: 'raichu', nivel: 250, especies: [{ pokeId: 26, pontos: 4 }, { pokeId: 159, pontos: 12 }] };
  assert.equal(regiaoDaHunt(h, jogo).id, 'johto');
});

test('XP usa o bônus que o servidor informa, separado para treinador e pokémon', () => {
  const lago = calcular(jogo, entrar(), pikachu, opcoes, 0).find((l) => l.h.slug === 'lago');
  assert.ok(Math.abs(lago.xpTr - lago.abates * 10 * 2) < 1e-6);
  assert.ok(Math.abs(lago.xpPk - lago.abates * 10 * 3) < 1e-6);
  assert.ok(Math.abs(lago.ouro - lago.abates * 2) < 1e-6);
});

test('bônus de XP com prazo vencido não conta', () => {
  const c = entrar();
  c.eu.bonusXp = { tr: 3, pk: 3, partes: [{ tr: 1.5, pk: 1.5, ate: 100 }, { tr: 2, pk: 2 }] };
  const lago = calcular(jogo, c, pikachu, opcoes, 200).find((l) => l.h.slug === 'lago');
  assert.ok(Math.abs(lago.xpTr - lago.abates * 10 * 2) < 1e-6);
});

test('só usa golpe que o nível já liberou, e o Z-Move quando o pokémon tem', () => {
  // Fraco o bastante para precisar de vários golpes por selvagem.
  const fraco = { ...pikachu, stats: { hp: 20, atk: 3, def: 20, spAtk: 3, spDef: 20 } };
  const lago = (p) => calcular(jogo, entrar(), p, opcoes, 0)[0];
  const normal = lago(fraco);
  const semTardio = structuredClone(jogo.especies.get(25));
  semTardio.attacks.pop();
  const outroJogo = { ...jogo, especies: new Map(jogo.especies).set(25, semTardio) };
  assert.equal(normal.abates, calcular(outroJogo, entrar(), fraco, opcoes, 0)[0].abates);
  assert.ok(lago({ ...fraco, tmElemental: 'ELECTRIC' }).abates > normal.abates);
});

test('pokémon sem atributos ou fora do catálogo não gera ranking', () => {
  assert.deepEqual(calcular(jogo, entrar(), { ...pikachu, stats: null }, opcoes, 0), []);
  assert.deepEqual(calcular(jogo, entrar(), { ...pikachu, speciesId: 9999 }, opcoes, 0), []);
});

test('abates medidos: só depois de 2 minutos, e zera ao trocar de hunt', () => {
  const c = entrar(0);
  for (let s = 0; s < 180; s += 10) {
    receber(c, { t: 'batalha', ev: [{ k: 'morte', quem: 'selvagem' }, { k: 'morte', quem: 'jogador' }] }, jogo, s * 1000);
  }
  assert.equal(abatesMedidos(c, 60_000), null);
  assert.equal(Math.round(abatesMedidos(c, 180_000)), 360);
  receber(c, { t: 'estado', estado: { huntSlug: 'gruta' } }, jogo, 180_000);
  assert.equal(abatesMedidos(c, 400_000), null);
});
