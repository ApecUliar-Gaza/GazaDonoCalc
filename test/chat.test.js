import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, parsePieces } from '../public/js/chat.js';

test('parseMoney understands everyday amounts', () => {
  assert.equal(parseMoney('12k'), 12000);
  assert.equal(parseMoney('£5,000'), 5000);
  assert.equal(parseMoney('about 2.5k'), 2500);
  assert.equal(parseMoney('1.2m'), 1200000);
  assert.equal(parseMoney('none'), 0);
  assert.equal(parseMoney('no idea'), null);
  assert.equal(parseMoney("I don't know"), null);
  assert.equal(parseMoney('not a number'), null);
  assert.equal(parseMoney('3 grand'), 3000);
});

test('parsePieces counts gold pieces', () => {
  assert.deepEqual(parsePieces('2 bangles, a necklace and three rings'), [
    { piece: 'bangle', count: 2 }, { piece: 'necklace', count: 1 }, { piece: 'ring', count: 3 },
  ]);
  assert.deepEqual(parsePieces('a pair of earrings and 2 gold sovereigns'), [{ piece: 'earrings', count: 1 }, { piece: 'coin', count: 2 }]);
  assert.deepEqual(parsePieces('nothing'), []);
});

import { goldAnswer } from '../public/js/chat.js';

test('gold question: a value is treated as money, never as grams', () => {
  assert.deepEqual(goldAnswer('£2000'), { kind: 'money', n: 2000 });
  assert.deepEqual(goldAnswer('2k'), { kind: 'money', n: 2000 });
  assert.deepEqual(goldAnswer("it's worth about 1500"), { kind: 'money', n: 1500 });
  assert.deepEqual(goldAnswer('3000 pounds'), { kind: 'money', n: 3000 });
  assert.deepEqual(goldAnswer('value'), { kind: 'money', n: null });
});

test('gold question: grams are recognised', () => {
  assert.deepEqual(goldAnswer('40g'), { kind: 'grams', n: 40 });
  assert.deepEqual(goldAnswer('about 35 grams'), { kind: 'grams', n: 35 });
  assert.deepEqual(goldAnswer('weight'), { kind: 'grams', n: null });
});

test('gold question: a bare number is asked about, not guessed', () => {
  assert.deepEqual(goldAnswer('2000'), { kind: 'ambiguous', n: 2000 });
  assert.equal(goldAnswer('2 bangles and a necklace').kind, 'pieces');
  assert.equal(goldAnswer('no idea').kind, 'pieces');
});

import { parseKarat, parseGrams, parsePercent, YES, NO } from '../public/js/chat.js';

test('parseMoney: stray numbers in nonsense are not accepted', () => {
  assert.equal(parseMoney('asdf 5'), null);
  assert.equal(parseMoney('hello123'), null);
  assert.equal(parseMoney('5k savings'), 5000);
  assert.equal(parseMoney('roughly £2,500'), 2500);
  assert.equal(parseMoney('2,5k'), 2500);
  assert.equal(parseMoney('1,250,000'), 1250000);
});

test('karat: "22k" is a karat in the karat question, "2.5k" is not', () => {
  assert.equal(parseKarat('22k'), 22);
  assert.equal(parseKarat('18 carat'), 18);
  assert.equal(parseKarat('916'), 22);
  assert.equal(parseKarat('not sure'), 0);
  assert.equal(parseKarat('2.5k'), null);
  assert.equal(parseKarat('banana'), null);
});

test('gold question: "22k" is asked about, "1.5k" is money, karat alone is noted', () => {
  assert.deepEqual(goldAnswer('22k'), { kind: 'karatOrMoney', n: 22 });
  assert.deepEqual(goldAnswer('1.5k'), { kind: 'money', n: 1500 });
  assert.deepEqual(goldAnswer('22ct'), { kind: 'karat', n: 22 });
  assert.equal(goldAnswer('blah blah').kind, 'unclear');
});

test('grams accept kg, oz and tola', () => {
  assert.equal(parseGrams('40g'), 40);
  assert.equal(parseGrams('1.2kg'), 1200);
  assert.equal(parseGrams('5 tola'), 58.32);
  assert.equal(parseGrams('lots'), null);
});

test('percent and yes/no are strict', () => {
  assert.equal(parsePercent('half'), 50);
  assert.equal(parsePercent('50%'), 50);
  assert.equal(parsePercent('all of it'), 100);
  assert.equal(parsePercent('150'), null);
  assert.equal(parsePercent('dunno lol'), null);
  assert.ok(YES.test('yeah'));
  assert.ok(NO.test('nope'));
  assert.ok(!YES.test('yellow') && !NO.test('yellow'));
  assert.ok(!YES.test('asdf') && !NO.test('asdf'));
});
