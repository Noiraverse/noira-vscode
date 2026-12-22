'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const oniguruma = require('vscode-oniguruma');
const { INITIAL, Registry, parseRawGrammar } = require('vscode-textmate');

const FILE = path.join(__dirname, '../syntaxes/noira.tmLanguage.json');

const grammar = (async () => {
  await oniguruma.loadWASM(fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')).buffer);
  const registry = new Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
      createOnigString: (text) => new oniguruma.OnigString(text),
    }),
    loadGrammar: async () => parseRawGrammar(fs.readFileSync(FILE, 'utf8'), FILE),
  });
  return registry.loadGrammar('source.noira');
})();

/** Every word and sign in the text with its innermost scope, as `text scope`. */
async function colors(source) {
  let state = INITIAL;
  const found = [];
  for (const line of source.split('\n')) {
    const { tokens, ruleStack } = (await grammar).tokenizeLine(line, state);
    state = ruleStack;
    for (const t of tokens) {
      const text = line.slice(t.startIndex, t.endIndex).trim();
      if (text) found.push(`${text} ${t.scopes.at(-1).replace(/\.noira$/, '')}`);
    }
  }
  return found;
}

async function has(source, ...expected) {
  const found = await colors(source);
  for (const e of expected) assert.ok(found.includes(e), `no "${e}" in:\n${found.join('\n')}`);
}

test('components and their fields', () =>
  has(
    'component Fire speed=-3.5 every:whole=90 target:Enemy on=false color=#4cb05a80 name="a # b" # note',
    'component storage.type.component',
    'Fire entity.name.type',
    'speed variable.other.property',
    '3.5 constant.numeric',
    'whole support.type',
    'Enemy entity.name.type',
    'on variable.other.property',
    'false constant.language.boolean',
    '#4cb05a80 constant.other.color',
    '"a # b" string.quoted.double',
    '# note comment.line.number-sign',
  ));

test('spawn blocks', () =>
  has(
    '  let boom = spawn\n    Position x=a.x + 1 y=2\n    Emitter on=true\n    Bullet',
    'spawn keyword.control',
    'Position entity.name.type',
    'x variable.other.property',
    'a variable.other',
    'on variable.other.property',
    'Bullet entity.name.type',
  ));

test('ranges are not decimals', async () => {
  assert.deepEqual((await colors('  for i in 0..4')).slice(-3), [
    '0 constant.numeric',
    '.. keyword.operator.range',
    '4 constant.numeric',
  ]);
  await has('  for i in low..high', 'high variable.other');
});

test('a word after a dot is a field', () =>
  has(
    '  fire.on = enemy.Enemy.all',
    'on variable.other.property',
    'Enemy entity.name.type',
    'all variable.other.property',
  ));

test('near, within and touching only where they mean something', async () => {
  await has('  for e in all Enemy near shot within 8', 'near keyword.control', 'within keyword.control');
  await has('  for e in all Enemy touching shot', 'touching keyword.control');
  await has('  if touching(rock, 4)', 'touching entity.name.function.call');
  await has('  let near = 4', 'near variable.other');
});

test('functions', () =>
  has(
    'fn hurt(enemy, amount)\n  play("hit", abs(x))\n  hurt(a, b)',
    'hurt entity.name.function',
    'amount variable.parameter',
    'play support.function',
    'hurt entity.name.function.call',
  ));

test('mistakes that show without checking', () =>
  has('  a = "open\n  b = #12\n\tc', '"open invalid.illegal.unclosed-text', '#12 invalid.illegal.color'));

const samples = path.join(__dirname, '../samples');
for (const sample of fs.readdirSync(samples)) {
  test(`nothing in ${sample} is left without a color or marked as wrong`, async () => {
    const file = fs.readdirSync(path.join(samples, sample)).find((name) => name !== 'main.scene');
    const source = fs.readFileSync(path.join(samples, sample, file), 'utf8');
    const odd = (await colors(source)).filter((c) => / (source|invalid.*)$/.test(c) && !/^[(),[\]]+ /.test(c));
    assert.deepEqual(odd, []);
  });
}
