// Checks real files with the real programs. It is skipped for the ones that aren't installed.
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { MAIN, check, find, isGame, playable } = require('../src/programs');

const SAMPLES = path.join(__dirname, '../samples');
/** A sample game for each of the names. */
const GAMES = { 'main.na': 'lamp', 'main.noi': 'stars', 'main.noira': 'tag' };
const SCENE = 'noir-scene 1\n[player]\nPosition x=1 y=1\n';

for (const name of /** @type {const} */ (['noira', 'noir'])) {
  const program = find(name, '');
  for (const main of MAIN) test(`${name} checks a ${main}`, { skip: !program && `${name} isn't installed` }, async (t) => {
    // A space and an accent, because Windows folders have them.
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira tést '));
    t.after(() => fs.rmSync(folder, { recursive: true }));
    const file = path.join(folder, main);
    const run = () => check(file, { [name]: program }, path.join(folder, 'result.json'));
    fs.cpSync(path.join(SAMPLES, GAMES[main]), folder, { recursive: true });
    if (name === 'noir' && !(await playable(program, file))) {
      assert.equal(await run(), undefined);
      return t.skip(`this build of noir can't read ${main}`);
    }
    assert.deepEqual(await run(), []);

    fs.writeFileSync(path.join(folder, 'main.scene'), SCENE);
    fs.writeFileSync(file, 'noira 1\non tick\n  player.sped = 1\n  playr.x = "a" + 1\n');
    const places = (await run()).map((m) => [m.scene, m.line, m.col]);
    assert.deepEqual(places.slice(0, 2), [[false, 3, 10], [false, 4, 3]]);

    fs.writeFileSync(path.join(folder, 'main.scene'), SCENE + 'Velocity x\n');
    const [mistake] = await run();
    assert.ok(mistake.scene && mistake.line === 4, JSON.stringify(mistake));
  });
}

test('the first of main.na, main.noi and main.noira is the game', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira-test-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  for (const name of ['main.scene', 'main.noira', 'main.noi']) fs.writeFileSync(path.join(folder, name), '');
  assert.ok(isGame(path.join(folder, 'main.noi')));
  assert.ok(!isGame(path.join(folder, 'main.noira')));
});

test('without a program there is nothing to say', async () => {
  assert.equal(await check(path.join(SAMPLES, 'lamp', 'main.na'), {}, ''), undefined);
  assert.equal(find('noira', path.join(__dirname, 'nothing-here')), undefined);
});
