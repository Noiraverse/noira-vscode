// Checks real files with the real programs. It is skipped for the ones that aren't installed.
'use strict';

const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { filesOf, firstOf, isForOthers, isLonePart, isProgram } = require('../src/parts');
const { MAIN, build, check, find, isGame, playsGames, takesPrograms } = require('../src/programs');

const SAMPLES = path.join(__dirname, '../samples');
/** A program in two files, with much of what only programs have. */
const PROGRAM = path.join(__dirname, 'program');
/** A game with a file of its own and two libraries. */
const GAME = path.join(__dirname, 'game');
/** A sample game for each of the names. */
const GAMES = { 'main.na': 'lamp', 'main.noi': 'stars', 'main.noira': 'tag' };
const SCENE = 'noir-scene 1\n[player]\nPosition x=1 y=1\n';

const noir = find('noir', '');
/** Skips the test when NoirEngine is missing or older than `noir check`. */
async function withoutEngine(t) {
  if (await playsGames(noir)) return false;
  t.skip(noir ? 'this build of noir has no `noir check`' : "noir isn't installed");
  return true;
}

for (const main of MAIN) test(`noir checks a ${main}`, async (t) => {
  if (await withoutEngine(t)) return;
  // A space and an accent, because Windows folders have them.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira tést '));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  const file = path.join(folder, main);
  fs.cpSync(path.join(SAMPLES, GAMES[main]), folder, { recursive: true });
  assert.deepEqual(await check(file, { noir }), []);

  fs.writeFileSync(path.join(folder, 'main.scene'), SCENE);
  fs.writeFileSync(file, 'noira 1\non tick\n  player.sped = 1\n  playr.x = "a" + 1\n');
  const places = (await check(file, { noir })).map((m) => [m.file, m.line, m.col]);
  assert.deepEqual(places.slice(0, 2), [[main, 3, 10], [main, 4, 3]]);

  fs.writeFileSync(path.join(folder, 'main.scene'), SCENE + 'Velocity x\n');
  const [mistake] = await check(file, { noir });
  assert.ok(mistake.file === 'main.scene' && mistake.line === 4, JSON.stringify(mistake));
});

test('checks and builds a program with the files it uses', { skip: !find('noira', '') && "noira isn't installed" }, async (t) => {
  const noira = find('noira', '');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira tést '));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  fs.cpSync(PROGRAM, folder, { recursive: true });
  const [file, used] = [path.join(folder, 'main.na'), path.join(folder, 'words.na')];
  if (!(await takesPrograms(noira))) {
    assert.equal(await check(file, { noira }), undefined);
    return t.skip('this build of noira is older than programs');
  }
  assert.deepEqual(await check(file, { noira }), []);
  const { program, trouble } = await build(noira, file);
  assert.equal(trouble, undefined);
  assert.match(execFileSync(program, { encoding: 'utf8' }), /^6 letters: "kitten"\r?\n/);

  fs.appendFileSync(used, '\nfn odd() -> int\n  return zz\n');
  const [mistake, ...rest] = await check(file, { noira });
  assert.ok(mistake.file === 'words.na' && mistake.col === 10 && !rest.length, JSON.stringify(mistake));
  assert.match((await build(noira, file)).trouble, /words\.na:\d+:10: /);
});

test('finds out which files make a program', () => {
  const [main, words] = [path.join(PROGRAM, 'main.na'), path.join(PROGRAM, 'words.na')];
  const game = path.join(SAMPLES, 'lamp', 'main.na');
  const lone = path.join(__dirname, 'nothing', 'words.na');
  assert.deepEqual(filesOf(main), [main, words]);
  assert.equal(firstOf(words), main);
  assert.equal(firstOf(game), game);
  assert.equal(firstOf(lone), lone);
  assert.ok(isProgram(main) && !isProgram(words) && !isProgram(game));
  assert.ok(isLonePart(words) && !isLonePart(main));
  for (const [name, sample] of Object.entries(GAMES)) {
    const file = path.join(SAMPLES, sample, name);
    assert.ok(!isLonePart(file) && !isProgram(file));
  }
});

test('finds the files and libraries of a game', () => {
  const files = ['main.na', 'hud.na', 'libraries/patrol.na', 'libraries/noice/noice.na', 'libraries/noice/pixel.na'];
  const paths = files.map((name) => path.join(GAME, name));
  assert.deepEqual(filesOf(paths[0]), paths);
  for (const file of paths) assert.equal(firstOf(file), paths[0]);
  assert.ok(isGame(paths[0]));
});

test('noir checks a game with libraries', async (t) => {
  if (await withoutEngine(t)) return;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira tést '));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  fs.cpSync(GAME, folder, { recursive: true });
  const file = path.join(folder, 'main.na');
  assert.deepEqual(await check(file, { noir }), []);

  fs.appendFileSync(path.join(folder, 'libraries/patrol.na'), '  let a = zz\n');
  fs.appendFileSync(path.join(folder, 'libraries/noice/pixel.na'), '\nfn odd() -> number\n  return zz\n');
  const places = (await check(file, { noir })).map((m) => [m.file, m.line, m.col]);
  assert.deepEqual(places.sort(), [['libraries/noice/pixel.na', 6, 10], ['libraries/patrol.na', 6, 11]]);
});

test('a game without a scene, or with another name, gives a hint', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira-test-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  for (const name of ['main.na', 'other.na']) {
    fs.writeFileSync(path.join(folder, name), 'noira 2\non tick\n  let a = 1\n');
    const [found, ...rest] = await check(path.join(folder, name), {});
    assert.ok(found.hint && !rest.length, JSON.stringify(found));
  }
});

test('a part of a program that nothing uses gives a hint', { skip: !find('noira', '') && "noira isn't installed" }, async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira-test-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  const file = path.join(folder, 'part.na');
  fs.writeFileSync(file, 'noira 1\nrecord Node value=0\n\nfn next(n: Node) -> int\n  return n.value + 1\n');
  const found = await check(file, { noira: find('noira', '') });
  assert.ok(found.length === 1 && found[0].hint, JSON.stringify(found));

  // Functions for other languages need no `fn main()`.
  fs.writeFileSync(file, 'noira 2\nexport fn half(n: int) -> int\n  return zz\n');
  assert.ok(isForOthers(file) && isProgram(file));
  const [mistake] = await check(file, { noira: find('noira', '') });
  if (mistake.line === 2) return t.skip('this build of noira is older than `export`');
  assert.ok(mistake.line === 3 && !mistake.hint, JSON.stringify(mistake));
});

test('the first of main.na, main.noi and main.noira is the game', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira-test-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  for (const name of ['main.scene', 'main.noira', 'main.noi']) fs.writeFileSync(path.join(folder, name), '');
  assert.ok(isGame(path.join(folder, 'main.noi')));
  assert.ok(!isGame(path.join(folder, 'main.noira')));
});

test('without a program there is nothing to say', async () => {
  assert.equal(await check(path.join(SAMPLES, 'lamp', 'main.na'), {}), undefined);
  assert.equal(await check(path.join(PROGRAM, 'main.na'), {}), undefined);
  assert.equal(find('noira', path.join(__dirname, 'nothing-here')), undefined);
});
