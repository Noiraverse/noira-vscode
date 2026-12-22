// Finds out which files belong together. Noira has games, which run frame by frame, and programs, which run once.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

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
  return /^fn main\(/m.test(read(file));
}

/**
 * A program's file, and then every file it takes in with `use`. Those are in the same folder and have the same ending.
 * @param {string} main
 * @returns {string[]}
 */
function filesOf(main) {
  const files = [main];
  // Files that are found on the way are added to the end.
  for (const file of files) {
    for (const [, name] of read(file).matchAll(/^use +(\w+)/gm)) {
      const used = path.join(path.dirname(main), name + path.extname(main));
      if (!files.includes(used) && fs.existsSync(used)) files.push(used);
    }
  }
  return files;
}

/**
 * The program that a file belongs to: itself, or the one in the same folder that uses it.
 * @param {string} file
 * @returns {string | undefined}
 */
function programOf(file) {
  if (isProgram(file)) return file;
  const [folder, ending] = [path.dirname(file), path.extname(file)];
  if (!fs.existsSync(folder)) return undefined;
  const others = fs.readdirSync(folder).filter((name) => path.extname(name) === ending).sort();
  // When several programs use the file, take `main`.
  others.sort((a, b) => Number(b === `main${ending}`) - Number(a === `main${ending}`));
  return others.map((name) => path.join(folder, name)).find((other) => isProgram(other) && filesOf(other).includes(file));
}

/**
 * Whether a file can only be a part of a program, because games don't have what is in it.
 * @param {string} file
 */
function isPart(file) {
  return /^(?:record|use) |^fn \w+\([^#\n]*(?::|->)/m.test(read(file)) && !isProgram(file);
}

module.exports = { isProgram, filesOf, programOf, isPart };
