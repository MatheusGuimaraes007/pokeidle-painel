// Rodar: node --test "src/PokeIdlePainel/tests/*.test.*"
import test from 'node:test';
import assert from 'node:assert/strict';
import { amplificar, danoMaximo, montarOnda, simularHunt, statsDoSelvagem, hpDeCombate } from '../web/calculo.mjs';

const neutro = () => 1;
const stats = { hp: 200, atk: 200, def: 200, spAtk: 200, spDef: 200 };
const golpe = { name: 'Raio', power: 100, type: 'ELECTRIC', category: 'SPECIAL', cooldownMs: 30_000 };
const pk = { nivel: 100, tipos: ['ELECTRIC'], stats, golpes: [golpe], ivSpeed: 0, maxHp: 2400 };
const selvagem = { pontos: 10, tipos: ['NORMAL'], stats: { hp: 20, atk: 20, def: 20, spAtk: 20, spDef: 20 }, golpes: [] };
const base = { pk, nivelHunt: 10, selvagens: [selvagem], efetividade: neutro };

test('dano segue a fórmula da Poképédia, com STAB e tipo', () => {
  // ((2*100/5 + 2) * 100 * 1) / 50 + 2 = 86; com STAB 1,5 = 129; super efetivo = 258
  assert.equal(danoMaximo(100, golpe, ['WATER'], stats, stats, 1), 86);
  assert.equal(danoMaximo(100, golpe, ['ELECTRIC'], stats, stats, 1), 129);
  assert.equal(danoMaximo(100, golpe, ['ELECTRIC'], stats, stats, 2), 258);
  assert.equal(danoMaximo(100, golpe, ['ELECTRIC'], stats, stats, 0), 0);
});

test('golpe físico usa ATK/DEF e especial usa Sp.Atk/Sp.Def', () => {
  const forte = { ...stats, atk: 400 };
  assert.ok(danoMaximo(100, { ...golpe, category: 'PHYSICAL' }, [], forte, stats, 1) > 86);
  assert.equal(danoMaximo(100, golpe, [], forte, stats, 1), 86);
});

test('atributos e vida do selvagem', () => {
  const s = statsDoSelvagem({ baseHp: 68, baseAtk: 68, baseDef: 68, baseSpAtk: 68, baseSpDef: 68 }, 200);
  assert.equal(s.hp, 200);
  assert.equal(hpDeCombate(s.hp), 2400);
  assert.equal(hpDeCombate(1), 24);
});

test('onda respeita a proporção dos pontos e o teto de 16', () => {
  const onda = montarOnda([{ pontos: 30 }, { pontos: 10 }]);
  assert.equal(onda.length, 16);
  assert.equal(onda.filter((i) => i === 0).length, 12);
  assert.deepEqual(montarOnda([{ pontos: 0 }]), [0]);
});

test('vantagem de tipo rende mais abates; imune rende zero', () => {
  const normal = simularHunt(base);
  const forte = simularHunt({ ...base, efetividade: () => 2 });
  const imune = simularHunt({ ...base, efetividade: () => 0 });
  assert.ok(forte.abatesH > normal.abatesH);
  assert.equal(imune.abatesH, 0);
  assert.equal(imune.msPorAbate, Infinity);
});

test('golpe em área rende mais', () => {
  const duro = { ...selvagem, stats: { ...selvagem.stats, hp: 40 } };
  const um = simularHunt({ ...base, selvagens: [duro] });
  const quatro = simularHunt({ ...base, selvagens: [duro], alvosPorGolpe: 4 });
  assert.ok(quatro.abatesH > um.abatesH);
});

test('golpe mortal conta morte mesmo com poção; golpe fraco não', () => {
  const bruto = { ...selvagem, stats: { ...selvagem.stats, spAtk: 9000 }, golpes: [golpe] };
  const mortal = simularHunt({ ...base, nivelHunt: 1000, selvagens: [bruto], pocao: true });
  assert.ok(mortal.risco > 1);
  assert.ok(mortal.mortesH > 0);
  assert.equal(simularHunt({ ...base, pocao: true }).mortesH, 0);
});

test('na hunt a vantagem de tipo é amplificada como na tabela da Poképédia', () => {
  const casos = { 0: 0, 0.25: 0.167, 0.5: 0.333, 1: 1, 2: 2.5, 4: 5.5 };
  for (const [v, esperado] of Object.entries(casos)) assert.equal(+amplificar(Number(v), 1.5).toFixed(3), esperado);
});

test('quem derrota tudo em um golpe chega ao ritmo que o próprio jogo estima, não mais', () => {
  // hunt-analyser.mjs do jogo: onda de 16 = 16 x (900 + 600 + 2000) + 2600 ms
  const doJogo = (16 / ((16 * 3500 + 2600) / 1000)) * 3600;
  const golpes = Array.from({ length: 30 }, (_, i) => ({ ...golpe, name: `G${i}`, power: 5000 }));
  const r = simularHunt({ ...base, pk: { ...pk, golpes }, selvagens: [{ ...selvagem, pontos: 40 }] });
  assert.ok(Math.abs(r.abatesH / doJogo - 1) < 0.03, `${r.abatesH} x ${doJogo}`);
});
