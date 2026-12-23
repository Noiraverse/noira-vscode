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

test('programs', async () => {
  await has('use lex', 'use keyword.control', 'lex entity.name.namespace');
  await has(
    'record Node value=0 left:Node items:[[int]] name="a"',
    'record storage.type.record',
    'left variable.other.property',
    'Node entity.name.type',
    'int support.type',
    'name variable.other.property',
  );
  await has(
    'fn insert(at: Node?, items: [int]) -> text',
    'at variable.parameter',
    'Node entity.name.type',
    '? keyword.operator.optional',
    'int support.type',
    '-> keyword.operator.arrow',
    'text support.type',
  );
  await has('  let a: [Node] = none', 'a variable.other', 'Node entity.name.type', '= keyword.operator.assignment', 'none constant.language.none');
  await has('  let id = start(own_path(), [], "", "")', 'start support.function', 'own_path support.function');
  await has('  while length(a) > b', 'while keyword.control', 'length support.function', 'b variable.other');
  await has('  push(a, Node(value=1, low = b == c))', 'push support.function', 'value variable.other.property', 'low variable.other.property', 'b variable.other');
});

test('libraries and memory', async () => {
  await has('library "SDL3.dll"', 'library keyword.control', '"SDL3.dll" string.quoted.double');
  await has(
    '  fn sdl_init(what: int32, to: bytes) -> bool = "SDL_Init"',
    'fn storage.type.function',
    'sdl_init entity.name.function',
    'int32 support.type',
    'bytes support.type',
    '"SDL_Init" string.quoted.double',
  );
  await has('fn add(m: Manager, take job: Job)', 'take keyword.control', 'job variable.parameter');
  await has('  for take job in m.jobs', 'take keyword.control', 'job variable.other', 'in keyword.control');
  await has('  let last = take ui.last', 'take keyword.control', 'ui variable.other');
  await has('  if take and copy(job) == 1', 'take variable.other', 'copy support.function');
  await has(
    '  let body: physics.Body? = physics.load("a")',
    'physics entity.name.namespace',
    'Body entity.name.type',
    '? keyword.operator.optional',
    'load entity.name.function.call',
  );
});

test('new in Noira 0.1.53', async () => {
  await has(
    'export fn half(n: int) -> int',
    'export storage.modifier',
    'fn storage.type.function',
    'half entity.name.function',
    'n variable.parameter',
    'int support.type',
  );
  await has('  sort(jobs, by=name)', 'sort support.function', 'by variable.other.property', 'name variable.other');
  await has('library "SDL3.dll", "libSDL3.so.0"', 'library keyword.control', '"libSDL3.so.0" string.quoted.double');
  await has('  let parts = split(trim(line), ",")', 'split support.function', 'trim support.function');
});

test('new in Noira 0.2.5', async () => {
  await has('const width = 7 // 2 # w', 'const storage.type', 'width variable.other.constant', '// keyword.operator.arithmetic', '# w comment.line.number-sign');
  await has('  x //= 2', '//= keyword.operator.assignment');
  await has('enum Page list new', 'enum storage.type.enum', 'Page entity.name.type', 'list variable.other.enummember', 'new variable.other.enummember');
  await has('  match page\n    Page.new, noice.Page.list', 'match keyword.control', 'Page entity.name.type', 'new variable.other.property', 'list variable.other.property');
  await has(
    '  print(f"{{a}} {join(names, ", ")} is {age // 2}\\t" + b)',
    '{{ constant.character.escape',
    '{ punctuation.section.embedded',
    'join support.function',
    '", " string.quoted.double',
    'is string.interpolated',
    'age variable.other',
    '\\t constant.character.escape',
    'b variable.other',
  );
  await has('fn load(problem: mistake) -> int or mistake', 'or keyword.control', 'mistake support.type');
  await has('  let a = try f() else problem', 'try keyword.control', 'else keyword.control', 'problem variable.other');
  await has('  fail "no name"', 'fail keyword.control');
  await has('  let all = wait + test + spawn + on', 'all variable.other', 'wait variable.other', 'test variable.other', 'spawn variable.other', 'on variable.other');
});

test('new lines are indented where a block begins', () => {
  const { indentationRules } = JSON.parse(fs.readFileSync(path.join(__dirname, '../language-configuration.json'), 'utf8'));
  const more = new RegExp(indentationRules.increaseIndentPattern);
  for (const line of ['  match page', '    Page.new, noice.Page.list', '    Page.new # one', '  let a = f() else', '  else']) assert.match(line, more);
  for (const line of ['  let a = f() else 0', '  match = 4', '  print("else")', 'const width = 80', 'enum Page list new', '  page = Page.new']) assert.doesNotMatch(line, more);
});

test('text with a \\ in it', async () => {
  await has('  print("a\\n\\"b\\\\" + c)', '\\n constant.character.escape', '\\" constant.character.escape', '\\\\ constant.character.escape', 'c variable.other');
  await has('  show(banner, "C:\\")', '"C:\\" string.quoted.double', 'banner variable.other');
});

const samples = ['lamp/main.na', 'stars/main.noi', 'tag/main.noira'].map((name) => path.join(__dirname, '../samples', name));
const program = ['main.na', 'words.na'].map((name) => path.join(__dirname, 'program', name));
const game = ['main.na', 'hud.na', 'libraries/patrol.na', 'libraries/noice/noice.na'].map((name) => path.join(__dirname, 'game', name));
for (const file of [...samples, ...program, ...game]) {
  test(`nothing in ${path.relative(path.join(__dirname, '..'), file)} is left without a color or marked as wrong`, async () => {
    const source = fs.readFileSync(file, 'utf8');
    const odd = (await colors(source)).filter((c) => / (source|invalid.*)$/.test(c) && !/^[(),[\]]+ /.test(c));
    assert.deepEqual(odd, []);
  });
}
