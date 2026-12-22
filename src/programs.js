// Finds and starts the `noira` and `noir` programs.
'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readMistakes, withoutEngineParts } = require('./mistakes');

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
  if (programs.noir && playable(noiraFile)) {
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
 * Whether NoirEngine can play a file: it takes only a `main.noira` with a `main.scene`.
 * @param {string} noiraFile
 */
function playable(noiraFile) {
  return path.basename(noiraFile) === 'main.noira' && isFile(path.join(path.dirname(noiraFile), 'main.scene'));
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

module.exports = { find, check, playable };
