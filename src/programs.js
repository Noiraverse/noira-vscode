// Finds and starts the `noira` and `noir` programs.
'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readMistakes, withoutEngineParts } = require('./mistakes');
const { filesOf, isLonePart, isNewGame, isProgram } = require('./parts');

/** The names a game's rules can have. If a folder has more than one, NoirEngine plays the first of them. */
const MAIN = ['main.na', 'main.noi', 'main.noira'];

/**
 * The full path of a program. VS Code can be older than the install and miss it in PATH, so this also looks where
 * Cargo puts programs. It never looks in the game's own folder.
 * @param {'noira' | 'noir'} name
 * @param {string} chosen  The path from the settings, or nothing.
 * @returns {string | undefined}
 */
function find(name, chosen) {
  if (chosen) return isFile(chosen) ? chosen : undefined;
  const folders = [...(process.env.PATH ?? '').split(path.delimiter), cargoFolder()];
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  return folders.filter(path.isAbsolute).map((folder) => path.join(folder, file)).find(isFile);
}

/** Where Cargo puts programs. */
function cargoFolder() {
  return path.join(process.env.CARGO_HOME || path.join(os.homedir(), '.cargo'), 'bin');
}

/** @param {string} file */
function isFile(file) {
  return path.isAbsolute(file) && fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
}

/**
 * Checks a saved game, or a program with every file it uses.
 * @param {string} noiraFile  Its first file.
 * @param {{ noira?: string, noir?: string }} programs
 * @param {string} resultFile  Where NoirEngine may write its result.
 * @returns {Promise<import('./mistakes').Mistake[] | undefined>}  Nothing when no program can check it.
 */
async function check(noiraFile, programs, resultFile) {
  const [folder, file] = [path.dirname(noiraFile), path.basename(noiraFile)];
  // The way Noira writes them, also on Windows.
  const files = filesOf(noiraFile).map((used) => path.relative(folder, used).replaceAll('\\', '/'));
  if (programs.noir && (await playable(programs.noir, noiraFile))) {
    // No frames: this loads the game and stops. It knows all of NoirEngine's components, which `noira check` doesn't.
    fs.rmSync(resultFile, { force: true });
    const args = ['run', '--headless', '--frames', '0', '--scene', 'main.scene', '--result', resultFile];
    const { code, output } = await start(programs.noir, args, folder);
    if (code === 0) return [];
    let reason;
    try {
      reason = JSON.parse(fs.readFileSync(resultFile, 'utf8')).reason;
    } catch {
      // It stopped before it could write a result.
    }
    return readMistakes(reason || output || "NoirEngine couldn't load this game.", [...files, 'main.scene']);
  }
  if (!programs.noira || !(await takes(programs.noira, noiraFile))) return undefined;
  // shortcut: this reads the text for people, use `check --json` once Noira has it.
  const { code, output } = await start(programs.noira, ['check', file], folder);
  if (code === 0) return [];
  const mistakes = readMistakes(output || "`noira check` couldn't read this file.", [...files, 'main.scene']);
  if (isLonePart(noiraFile)) {
    // Before 0.1.54, Noira reads it as a game, so what it says may be wrong. After that, it only misses `fn main()`.
    const others = mistakes.filter((m) => !m.message.startsWith('a program starts at `fn main()`'));
    const read = others.length < mistakes.length;
    const message = `No game or program here uses this file${read ? '' : ", so it wasn't checked"}. A program starts at \`fn main()\`.`;
    return [...(read ? others : []), { file, line: 1, col: 0, message, hint: true }];
  }
  return isProgram(noiraFile) ? mistakes : withoutEngineParts(mistakes);
}

/**
 * The rules that NoirEngine plays in a folder.
 * @param {string} folder
 * @returns {string | undefined}
 */
function rulesIn(folder) {
  return MAIN.map((name) => path.join(folder, name)).find(isFile);
}

/**
 * Whether a file is the rules of a whole game, with a `main.scene` next to it. NoirEngine takes nothing else.
 * @param {string} noiraFile
 */
function isGame(noiraFile) {
  const folder = path.dirname(noiraFile);
  return rulesIn(folder) === noiraFile && isFile(path.join(folder, 'main.scene')) && !isProgram(noiraFile);
}

/**
 * Whether this build of NoirEngine can play a file.
 * @param {string} noir
 * @param {string} noiraFile
 */
async function playable(noir, noiraFile) {
  if (!isGame(noiraFile)) return false;
  const name = path.basename(noiraFile);
  return isNewGame(noiraFile) ? playsNewGames(noir, name) : reads(noir, name);
}

/** What {@link ask} found out, by program, its date and the question. @type {Map<string, Promise<boolean>>} */
const known = new Map();

/**
 * Finds out once what a build of a program can do, by trying it in an empty folder.
 * @param {string} program
 * @param {string} question
 * @param {(folder: string) => Promise<boolean>} attempt
 * @returns {Promise<boolean>}
 */
function ask(program, question, attempt) {
  const key = `${program}|${fs.statSync(program).mtimeMs}|${question}`;
  const test = async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira-'));
    try {
      return await attempt(folder);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  };
  const answer = known.get(key) ?? test();
  known.set(key, answer);
  return answer;
}

/**
 * Whether a build of NoirEngine reads rules from a file with this name. An older one plays the scene without them and
 * reports no mistakes, so this gives it a file that is wrong and sees if it complains.
 * @param {string} noir
 * @param {string} name
 * @returns {Promise<boolean>}
 */
function reads(noir, name) {
  return ask(noir, name, async (folder) => {
    fs.writeFileSync(path.join(folder, 'main.scene'), 'noir-scene 1\n');
    fs.writeFileSync(path.join(folder, name), 'not noira\n');
    const args = ['run', '--headless', '--frames', '0', '--scene', 'main.scene', '--result', 'result.json'];
    return (await start(noir, args, folder)).code !== 0;
  });
}

/** Writes a small game that needs Noira 0.1.36. @param {string} folder @param {string} name */
function writeNewGame(folder, name) {
  fs.writeFileSync(path.join(folder, 'main.scene'), 'noir-scene 1\n');
  fs.writeFileSync(path.join(folder, name), 'noira 2\nuse part\n\non tick\n  let a = half(2)\n');
  fs.writeFileSync(path.join(folder, `part${path.extname(name)}`), 'noira 2\nfn half(x: number) -> number\n  return x / 2\n');
}

/**
 * Whether a build of NoirEngine plays games that {@link isNewGame} is about.
 * @param {string} noir
 * @param {string} name
 */
function playsNewGames(noir, name) {
  return ask(noir, `new ${name}`, async (folder) => {
    writeNewGame(folder, name);
    const args = ['run', '--headless', '--frames', '0', '--scene', 'main.scene', '--result', 'result.json'];
    return (await start(noir, args, folder)).code === 0;
  });
}

/**
 * Whether a build of Noira is new enough for a file. An older one finds mistakes that aren't there.
 * @param {string} noira
 * @param {string} noiraFile
 */
async function takes(noira, noiraFile) {
  if (isProgram(noiraFile)) return takesPrograms(noira);
  if (!isNewGame(noiraFile)) return true;
  return ask(noira, 'new game', async (folder) => {
    writeNewGame(folder, 'main.noira');
    return (await start(noira, ['check', 'main.noira'], folder)).code === 0;
  });
}

/**
 * Whether a build of Noira takes programs. One before 0.0.31 reads them as games and finds mistakes that aren't there.
 * @param {string} noira
 * @returns {Promise<boolean>}
 */
function takesPrograms(noira) {
  return ask(noira, 'program', async (folder) => {
    fs.writeFileSync(path.join(folder, 'main.noira'), 'noira 1\nfn main()\n  exit(0)\n');
    return (await start(noira, ['check', 'main.noira'], folder)).code === 0;
  });
}

/**
 * Builds a program with `noira build`, which puts it in a `build` folder next to the file.
 * @param {string} noira
 * @param {string} noiraFile
 * @returns {Promise<{ program?: string, trouble?: string }>}  Where the program is, or why there is none.
 */
async function build(noira, noiraFile) {
  const { code, output, printed } = await start(noira, ['build', noiraFile], path.dirname(noiraFile), 300_000);
  if (code !== 0) return { trouble: output.trim() || "`noira build` couldn't build this program." };
  return { program: printed.trim().split(/\r?\n/).at(-1) };
}

/**
 * @param {string} program
 * @param {string[]} args
 * @param {string} cwd
 * @param {number} [timeout]  In milliseconds.
 * @returns {Promise<{ code: number, output: string, printed: string }>}  `output` is what it wrote to stderr.
 */
function start(program, args, cwd, timeout = 60_000) {
  // The first time, NoirEngine downloads Noira, which can take a while.
  // Before 0.1.0, `noira build` starts Cargo, which VS Code can miss in PATH too.
  const env = { ...process.env, PATH: [process.env.PATH ?? '', cargoFolder()].join(path.delimiter) };
  return new Promise((resolve) => {
    execFile(program, args, { cwd, timeout, windowsHide: true, env }, (error, printed, stderr) => {
      const name = path.basename(program);
      if (!error) resolve({ code: 0, output: stderr, printed });
      else if (error.killed) resolve({ code: 1, output: `${name} took too long.`, printed });
      else if (typeof error.code === 'number') resolve({ code: error.code, output: stderr, printed });
      else resolve({ code: 1, output: `${name} didn't start: ${error.message}`, printed });
    });
  });
}

module.exports = { MAIN, build, check, find, isGame, playable, rulesIn, takes };
