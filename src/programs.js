// Finds and starts the `noira` and `noir` programs.
'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readMistakes } = require('./mistakes');
const { filesOf, isLonePart, isProgram } = require('./parts');

/** The names a game's rules can have. If a folder has more than one, NoirEngine plays the first of them. */
const MAIN = ['main.na', 'main.noi', 'main.noira'];
/** What NoirEngine needs to play a game. */
const NEEDS = `NoirEngine plays a ${MAIN.slice(0, -1).join(', ')} or ${MAIN.at(-1)} with a main.scene next to it.`;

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
 * Checks a saved game with NoirEngine or a program with Noira, and every file it uses.
 * @param {string} noiraFile  Its first file.
 * @param {{ noira?: string, noir?: string }} programs
 * @returns {Promise<import('./mistakes').Mistake[] | undefined>}  Nothing when the program for it is missing or too old.
 */
async function check(noiraFile, programs) {
  const [folder, file] = [path.dirname(noiraFile), path.basename(noiraFile)];
  /** @param {string} message */
  const hint = (message) => ({ file, line: 1, col: 0, message, hint: true });
  const lone = isLonePart(noiraFile);
  if (!lone && !isProgram(noiraFile)) {
    if (!isGame(noiraFile)) return [hint(`${NEEDS} So this file wasn't checked.`)];
    return (await playsGames(programs.noir)) ? mistakesOf(programs.noir, noiraFile, [...namesOf(noiraFile), 'main.scene']) : undefined;
  }
  if (!lone) return (await takesPrograms(programs.noira)) ? mistakesOf(programs.noira, noiraFile, namesOf(noiraFile)) : undefined;

  const mistakes = (await takesPrograms(programs.noira)) ? await mistakesOf(programs.noira, noiraFile, [file]) : [];
  // Noira reads it as a program and misses `fn main()`. If it doesn't say so, it took it for something else.
  const others = mistakes.filter((m) => !m.message.startsWith('a program starts at `fn main()`'));
  const read = others.length < mistakes.length;
  const message = `No game or program here uses this file${read ? '' : ", so it wasn't checked"}. A program starts at \`fn main()\`.`;
  return [...(read ? others : []), hint(message)];
}

/**
 * The names of a game's or program's files as Noira writes them, also on Windows.
 * @param {string} first
 */
function namesOf(first) {
  return filesOf(first).map((used) => path.relative(path.dirname(first), used).replaceAll('\\', '/'));
}

/**
 * What `noir check` or `noira check` says about a file.
 * @param {string} program
 * @param {string} noiraFile
 * @param {string[]} names  As {@link readMistakes} takes them.
 */
async function mistakesOf(program, noiraFile, names) {
  const { code, output } = await start(program, ['check', path.basename(noiraFile)], path.dirname(noiraFile));
  // shortcut: this reads the text for people, use `check --json` once there is one.
  return code === 0 ? [] : readMistakes(output || `${path.basename(program)} couldn't read this file.`, names);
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
 * Whether NoirEngine is there and new enough for `noir check`, which came when it took over games from Noira.
 * @param {string | undefined} noir
 * @returns {Promise<boolean>}
 */
async function playsGames(noir) {
  return noir !== undefined && ask(noir, 'game', async (folder) => {
    fs.writeFileSync(path.join(folder, 'main.scene'), 'noir-scene 1\n');
    // NoirEngine 0.0.219 needs the first line, and one with Noira 0.2.5 doesn't take it.
    for (const first of ['noira 2\n', '']) {
      fs.writeFileSync(path.join(folder, 'main.na'), `${first}on tick\n  let a = 1\n`);
      if ((await start(noir, ['check', 'main.na'], folder)).code === 0) return true;
    }
    return false;
  });
}

/**
 * Whether Noira is there and new enough. One before 0.2.5 finds mistakes in programs that aren't there.
 * @param {string | undefined} noira
 * @returns {Promise<boolean>}
 */
async function takesPrograms(noira) {
  return noira !== undefined && ask(noira, 'program', async (folder) => {
    fs.writeFileSync(path.join(folder, 'main.na'), 'const code = 0\n\nfn main()\n  exit(code)\n');
    return (await start(noira, ['check', 'main.na'], folder)).code === 0;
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

module.exports = { MAIN, NEEDS, build, check, find, isGame, playsGames, rulesIn, takesPrograms };
