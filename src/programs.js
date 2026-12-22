// Finds and starts the `noira` and `noir` programs.
'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readMistakes, withoutEngineParts } = require('./mistakes');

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
  const cargo = process.env.CARGO_HOME || path.join(os.homedir(), '.cargo');
  const folders = [...(process.env.PATH ?? '').split(path.delimiter), path.join(cargo, 'bin')];
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  return folders.filter(path.isAbsolute).map((folder) => path.join(folder, file)).find(isFile);
}

/** @param {string} file */
function isFile(file) {
  return path.isAbsolute(file) && fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
}

/**
 * Checks a saved game.
 * @param {string} noiraFile
 * @param {{ noira?: string, noir?: string }} programs
 * @param {string} resultFile  Where NoirEngine may write its result.
 * @returns {Promise<import('./mistakes').Mistake[] | undefined>}  Nothing when no program can check it.
 */
async function check(noiraFile, programs, resultFile) {
  const [folder, file] = [path.dirname(noiraFile), path.basename(noiraFile)];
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
    return readMistakes(reason || output || "NoirEngine couldn't load this game.", file);
  }
  if (!programs.noira) return undefined;
  // shortcut: this reads the text for people, use `check --json` once Noira has it.
  const { code, output } = await start(programs.noira, ['check', file], folder);
  if (code === 0) return [];
  return withoutEngineParts(readMistakes(output || "`noira check` couldn't read this game.", file));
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
  return rulesIn(folder) === noiraFile && isFile(path.join(folder, 'main.scene'));
}

/**
 * Whether this build of NoirEngine can play a file.
 * @param {string} noir
 * @param {string} noiraFile
 */
async function playable(noir, noiraFile) {
  return isGame(noiraFile) && reads(noir, path.basename(noiraFile));
}

/** What {@link reads} found, by program, its date and the file name. @type {Map<string, Promise<boolean>>} */
const known = new Map();

/**
 * Whether a build of NoirEngine reads rules from a file with this name. An older one plays the scene without them and
 * reports no mistakes, so this gives it a file that is wrong and sees if it complains.
 * @param {string} noir
 * @param {string} name
 * @returns {Promise<boolean>}
 */
function reads(noir, name) {
  const key = `${noir}|${fs.statSync(noir).mtimeMs}|${name}`;
  const test = async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'noira-'));
    try {
      fs.writeFileSync(path.join(folder, 'main.scene'), 'noir-scene 1\n');
      fs.writeFileSync(path.join(folder, name), 'not noira\n');
      const args = ['run', '--headless', '--frames', '0', '--scene', 'main.scene', '--result', 'result.json'];
      return (await start(noir, args, folder)).code !== 0;
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  };
  const answer = known.get(key) ?? test();
  known.set(key, answer);
  return answer;
}

/**
 * @param {string} program
 * @param {string[]} args
 * @param {string} cwd
 * @returns {Promise<{ code: number, output: string }>}
 */
function start(program, args, cwd) {
  return new Promise((resolve) => {
    execFile(program, args, { cwd, timeout: 20_000, windowsHide: true }, (error, _, stderr) => {
      if (!error) resolve({ code: 0, output: stderr });
      else if (error.killed) resolve({ code: 1, output: `${path.basename(program)} took too long to check this game.` });
      else if (typeof error.code === 'number') resolve({ code: error.code, output: stderr });
      else resolve({ code: 1, output: `${path.basename(program)} didn't start: ${error.message}` });
    });
  });
}

module.exports = { MAIN, find, check, isGame, playable, rulesIn };
