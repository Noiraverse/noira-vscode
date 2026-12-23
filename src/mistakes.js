// Reads the mistakes that `noira` and `noir` report. Nothing here needs VS Code, so the tests can run it alone.
'use strict';

/**
 * @typedef {object} Mistake
 * @property {string} file    The name of the file it is in, without its folder.
 * @property {number} line    Counted from 1.
 * @property {number} col     Counted from 1, in whole characters. 0 stands for the whole line.
 * @property {string} message
 * @property {boolean} [hint] Good to know, but not a mistake.
 */

/**
 * @param {string} text  What the program printed about the mistakes.
 * @param {string[]} files  The names of the files it can be about. What has no place goes to the first.
 * @returns {Mistake[]}
 */
function readMistakes(text, files) {
  /** @type {Mistake[]} */
  const mistakes = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('note: ')) continue;
    const file = files.find((name) => line.startsWith(`${name}:`)) ?? files[0];
    const rest = line.startsWith(`${file}:`) ? line.slice(file.length) : '';
    const place = /^:(\d+):(\d+): (.*)$/.exec(rest);
    // NoirEngine writes "scene `main.scene`, line 3: ..." and gives no column.
    const inScene = /^scene `[^`]*`(?:, line (\d+))?[:,] (.*)$/.exec(line);
    if (place) {
      mistakes.push({ file, line: +place[1], col: +place[2], message: place[3] });
    } else if (inScene) {
      mistakes.push({ file: 'main.scene', line: +(inScene[1] ?? 1), col: 0, message: inScene[2] });
    } else if (rest) {
      mistakes.push({ file, line: 1, col: 0, message: rest.replace(/^:\s*/, '') });
    } else if (mistakes.length) {
      mistakes[mistakes.length - 1].message += `\n${line}`;
    } else {
      mistakes.push({ file, line: 1, col: 0, message: line });
    }
  }
  return mistakes;
}

/**
 * The part of a line to underline, as positions in a JavaScript string.
 * @param {string} line
 * @param {number} col  As in {@link Mistake}.
 * @returns {[number, number]}
 */
function underline(line, col) {
  const end = line.trimEnd().length;
  if (col === 0) return [line.length - line.trimStart().length, end];
  // Noira counts an emoji as one character, and JavaScript as two.
  const start = Array.from(line).slice(0, col - 1).join('').length;
  // Something is missing at the end of the line, so underline the last character.
  if (start >= end) return [Math.max(end - 1, 0), Math.max(end, 1)];
  const token = /^(?:"[^"]*"?|#?\w+(?:\.\d+)?|\s+|[^\s\w]{1,2})/u.exec(line.slice(start));
  return [start, start + (token ? token[0].length : 1)];
}

module.exports = { readMistakes, underline };
