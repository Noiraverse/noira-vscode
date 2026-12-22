// Checks real files with the real programs. It is skipped for the ones that aren't installed.
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { check, find } = require('../src/programs');

const GOOD = fs.readFileSync(path.join(__dirname, 'game.noira'), 'utf8');
const SCENE = 'noir-scene 1\n[player]\nPosition x=1 y=1\nVelocity\nSprite w=8 h=8\n[score]\nText text="0"\nCounter\n';

for (const name of /** @type {const} */ (['noira', 'noir'])) {
  const program = find(name, '');
  test(`${name} checks a game`, { skip: !program && `${name} isn't installed` }, async () => {
    // A space and an accent, because Windows folders have them.
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira tést '));
    const file = path.join(folder, 'main.noira');
    const run = () => check(file, { [name]: program }, path.join(folder, 'result.json'));
    fs.writeFileSync(file, GOOD);
    fs.writeFileSync(path.join(folder, 'main.scene'), SCENE);
    assert.deepEqual(await run(), []);

    fs.writeFileSync(file, 'noira 1\non tick\n  player.sped = 1\n  playr.x = "a" + 1\n');
    const places = (await run()).map((m) => [m.scene, m.line, m.col]);
    assert.deepEqual(places.slice(0, 2), [[false, 3, 10], [false, 4, 3]]);

    fs.writeFileSync(path.join(folder, 'main.scene'), SCENE + 'Counter value\n');
    const [mistake] = await run();
    assert.ok(mistake.scene && mistake.line === 9, JSON.stringify(mistake));
    fs.rmSync(folder, { recursive: true });
  });
}

test('without a program there is nothing to say', async () => {
  assert.equal(await check(path.join(__dirname, 'game.noira'), {}, ''), undefined);
  assert.equal(find('noira', path.join(__dirname, 'nothing-here')), undefined);
});
