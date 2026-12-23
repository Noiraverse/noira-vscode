// Finds out which files belong together. Noira has games, which run frame by frame, and programs, which run once. Both can
// have several files: `use hud` takes in `hud.na` from the same folder, or a library from the folder `libraries`.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ENDINGS = ['.na', '.noi', '.noira'];

/** @param {string} file */
function read(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/**
 * Whether a file is a program and not a game. Noira decides it the same way.
 * @param {string} file
 */
function isProgram(file) {
  return /^fn main\(/m.test(read(file)) || isForOthers(file);
}

/**
 * Whether a file only has functions that programs in other languages can call. It can be checked like a program, but not run.
 * @param {string} file
 */
function isForOthers(file) {
  const source = read(file);
  return /^export +fn /m.test(source) && !/^fn main\(/m.test(source);
}

/**
 * Whether a file is the first one of a program or a game. Only the first file of a game can have events.
 * @param {string} file
 */
function isFirst(file) {
  return /^(?:fn main\(|export +fn |on (?:start|tick|late)\b)/m.test(read(file)) || path.parse(file).name === 'main';
}

/**
 * The first file of a game or program, and then every file it takes in with `use`.
 * @param {string} first
 * @returns {string[]}
 */
function filesOf(first) {
  const libraries = path.join(path.dirname(first), 'libraries');
  const files = [first];
  // Files that are found on the way are added to the end.
  for (const file of files) {
    for (const [, name] of read(file).matchAll(/^use +(\w+)/gm)) {
      const [folder, ending] = [path.dirname(file), path.extname(file)];
      const own = path.join(folder, name + ending);
      const shared = [ending, ...ENDINGS]
        .flatMap((end) => [path.join(libraries, name + end), path.join(libraries, name, name + end)])
        .find((place) => fs.existsSync(place));
      // A library in a folder of its own comes with more files, and those come first there.
      const used = shared && (folder === libraries || !fs.existsSync(own)) ? shared : own;
      if (!files.includes(used) && fs.existsSync(used)) files.push(used);
    }
  }
  return files;
}

/**
 * The first file of the game or program that a file belongs to. That is the file itself when nothing uses it.
 * @param {string} file
 * @returns {string}
 */
function firstOf(file) {
  if (isFirst(file)) return file;
  const folders = [path.dirname(file)];
  // A library is in `libraries`, or in a folder of its own there, and what uses it is next to `libraries`.
  for (const folder of [path.dirname(file), path.dirname(path.dirname(file))]) {
    if (path.basename(folder) === 'libraries') folders.push(path.dirname(folder));
  }
  for (const folder of folders) {
    if (!fs.existsSync(folder)) continue;
    const names = fs.readdirSync(folder).filter((name) => ENDINGS.includes(path.extname(name)));
    // When several use the file, take `main`.
    names.sort((a, b) => Number(path.parse(b).name === 'main') - Number(path.parse(a).name === 'main') || (a < b ? -1 : 1));
    const first = names.map((name) => path.join(folder, name)).find((other) => isFirst(other) && filesOf(other).includes(file));
    if (first) return first;
  }
  return file;
}

/**
 * Whether a file that nothing uses may be a part of a program. Only programs have records, and they need types.
 * @param {string} file  As {@link firstOf} gives it.
 */
function isLonePart(file) {
  return /^(?:record|library) |^fn \w+\([^#\n]*(?::|->)/m.test(read(file)) && !isFirst(file);
}

/**
 * Whether a game needs Noira 0.1.36: it has more than one file, begins with `noira 2` or says types in a function.
 * @param {string} first
 */
function isNewGame(first) {
  return /^(?:use |noira +2\b|fn \w+\([^#\n]*(?::|->))/m.test(read(first)) && !isProgram(first);
}

module.exports = { filesOf, firstOf, isForOthers, isLonePart, isNewGame, isProgram };
