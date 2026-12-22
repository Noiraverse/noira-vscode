'use strict';

const assert = require('node:assert');
const { test } = require('node:test');
const { readMistakes, underline, withoutEngineParts } = require('../src/mistakes');

const FILES = ['main.noira', 'main.scene'];
const under = (line, col) => line.slice(...underline(line, col));

test('reads what `noira check` prints', () => {
  const text =
    'note: no main.scene here, so no scene ids are known.\r\n' +
    'main.noira:6:7: a thing with `Enemy` has no field `sped`. Did you mean `speed`?\r\n' +
    'main.scene:2:1: expected `field=value`, not `y`.\r\n';
  assert.deepEqual(readMistakes(text, FILES), [
    { file: 'main.noira', line: 6, col: 7, message: 'a thing with `Enemy` has no field `sped`. Did you mean `speed`?' },
    { file: 'main.scene', line: 2, col: 1, message: 'expected `field=value`, not `y`.' },
  ]);
});

test('reads what NoirEngine says about a scene', () => {
  assert.deepEqual(readMistakes('scene `main.scene`, line 4: `Body` has no field `kid`.', FILES), [
    { file: 'main.scene', line: 4, col: 0, message: '`Body` has no field `kid`.' },
  ]);
  assert.deepEqual(readMistakes('scene `main.scene`: cannot read `images/a.png`.', FILES), [
    { file: 'main.scene', line: 1, col: 0, message: 'cannot read `images/a.png`.' },
  ]);
});

test('reads mistakes in every file of a program', () => {
  const text = "words.na:3:9: there is no `zz` here.\nmain.na:2:5: can't use this file. more.na: No such file";
  assert.deepEqual(readMistakes(text, ['main.na', 'words.na']), [
    { file: 'words.na', line: 3, col: 9, message: 'there is no `zz` here.' },
    { file: 'main.na', line: 2, col: 5, message: "can't use this file. more.na: No such file" },
  ]);
});

test('keeps what has no place', () => {
  assert.deepEqual(readMistakes('main.noira: `Sprite` is already a component.', FILES), [
    { file: 'main.noira', line: 1, col: 0, message: '`Sprite` is already a component.' },
  ]);
  assert.deepEqual(readMistakes('something new\nand more', FILES), [
    { file: 'main.noira', line: 1, col: 0, message: 'something new\nand more' },
  ]);
});

test('one hint stands in for mistakes about parts of NoirEngine', () => {
  const unknown = readMistakes('main.noira:5:12: there is no component `Body`.\nmain.noira:6:7: other', FILES);
  const [hint, ...rest] = withoutEngineParts(unknown);
  assert.ok(hint.hint && hint.line === 5 && !rest.length);
  const typo = readMistakes('main.noira:5:12: there is no component `Bodi`.', FILES);
  assert.deepEqual(withoutEngineParts(typo), typo);
});

test('underlines a whole word, text or color', () => {
  assert.equal(under('  enemy.sped = 1', 9), 'sped');
  assert.equal(under('  say("hi you")', 7), '"hi you"');
  assert.equal(under('  a = #ff80', 7), '#ff80');
  assert.equal(under('\tfoo()', 1), '\t');
  assert.equal(under('  let q = "😀" + abc', 17), 'abc');
});

test('underlines something when the place is the end or the whole line', () => {
  assert.equal(under('  let x =', 10), '=');
  assert.equal(under('  Body kid=1', 0), 'Body kid=1');
  assert.deepEqual(underline('', 1), [0, 1]);
});
