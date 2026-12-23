'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');
const { underline } = require('./mistakes');
const { firstOf, isForOthers, isLonePart, isProgram } = require('./parts');
const { MAIN, build, check, find, isGame, playable, rulesIn, takes } = require('./programs');

const HELP = 'https://github.com/Noiraverse/noira-vscode#install';

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  const problems = vscode.languages.createDiagnosticCollection('noira');
  /** The number of the latest check of each file, so that a slow older one can't replace it. @type {Map<string, number>} */
  const latest = new Map();
  /** The files with underlined mistakes, by the game or program they belong to. @type {Map<string, vscode.Uri[]>} */
  const underlined = new Map();
  /** The games and programs that run now, by file. @type {Map<string, vscode.TaskExecution>} */
  const running = new Map();
  let told = false;
  let checks = 0;

  fs.mkdirSync(context.globalStorageUri.fsPath, { recursive: true });
  /** @param {string} name */
  const resultFile = (name) => path.join(context.globalStorageUri.fsPath, `${name}-${process.pid}.json`);

  const programs = () => {
    const settings = vscode.workspace.getConfiguration('noira');
    return { noira: find('noira', settings.get('noiraPath', '')), noir: find('noir', settings.get('noirPath', '')) };
  };

  /**
   * Checks a saved game or program and underlines its mistakes.
   * @param {string} file  As {@link gameOf} gives it.
   * @returns {Promise<import('./mistakes').Mistake[] | undefined>}
   */
  const checkFile = async (file) => {
    const turn = ++checks;
    latest.set(file, turn);
    const result = resultFile(`check-${turn}`);
    const found = programs();
    const mistakes = await check(file, found, result);
    fs.rmSync(result, { force: true });
    if (latest.get(file) !== turn) return mistakes;
    await show(file, mistakes ?? []);
    if (!mistakes) tellOnce(`${missing(file, found)} Until then, mistakes in this file won't be underlined.`);
    return mistakes;
  };

  /**
   * @param {string} file
   * @param {import('./mistakes').Mistake[]} mistakes
   */
  const show = async (file, mistakes) => {
    const names = [...new Set(mistakes.map((m) => m.file))];
    const uris = names.map((name) => vscode.Uri.file(path.join(path.dirname(file), name)));
    for (const uri of underlined.get(file) ?? []) {
      if (!uris.some((other) => other.fsPath === uri.fsPath)) problems.delete(uri);
    }
    underlined.set(file, uris);
    for (const [i, uri] of uris.entries()) {
      const here = mistakes.filter((m) => m.file === names[i]);
      const document = await vscode.workspace.openTextDocument(uri);
      problems.set(uri, here.map((m) => {
        const line = Math.min(m.line, document.lineCount) - 1;
        const [from, to] = underline(document.lineAt(line).text, m.col);
        const { Information, Error } = vscode.DiagnosticSeverity;
        const problem = new vscode.Diagnostic(new vscode.Range(line, from, line, to), m.message, m.hint ? Information : Error);
        problem.source = 'noira';
        return problem;
      }));
    }
  };

  /** Says once how to get the programs. Colors work without them. @param {string} text */
  const tellOnce = async (text) => {
    if (told || context.globalState.get('quiet')) return;
    told = true;
    const answer = await vscode.window.showInformationMessage(text, 'How to Install', "Don't Show Again");
    if (answer === 'How to Install') openHelp();
    if (answer === "Don't Show Again") context.globalState.update('quiet', true);
  };

  /** The game or program of the open editor, with all its files saved. Says so if there is none. */
  const currentFile = async () => {
    const document = vscode.window.activeTextEditor?.document;
    const file = document && gameOf(document);
    if (!file) {
      vscode.window.showErrorMessage('Open a Noira file first.');
      return undefined;
    }
    for (const open of vscode.workspace.textDocuments) {
      if (open.isDirty && gameOf(open) === file && !(await open.save())) return undefined;
    }
    return file;
  };

  const run = async () => {
    const file = await currentFile();
    if (!file) return;
    if (isLonePart(file)) {
      vscode.window.showErrorMessage(`No game or program here uses ${path.basename(file)}. A program starts at \`fn main()\`.`);
      return;
    }
    if (isForOthers(file)) {
      const text = `${path.basename(file)} has no \`fn main()\`, so there is nothing to run. Other programs can call its functions after \`noira build --library\`.`;
      vscode.window.showErrorMessage(text);
      return;
    }
    const { noira, noir } = programs();
    const once = isProgram(file);
    const window = noir && (await playable(noir, file));
    let program = window ? noir : noira;
    if (!program || (!window && !(await takes(program, file)))) {
      if ((await vscode.window.showErrorMessage(missing(file, programs()), 'How to Install')) === 'How to Install') openHelp();
      return;
    }
    const mistakes = await checkFile(file);
    if (mistakes?.some((m) => !m.hint)) {
      vscode.commands.executeCommand('workbench.actions.view.problems');
      return;
    }

    const old = running.get(file);
    if (old) {
      const ended = new Promise((resolve) => {
        const listener = vscode.tasks.onDidEndTask((e) => {
          if (e.execution !== old) return;
          listener.dispose();
          resolve(undefined);
        });
      });
      old.terminate();
      await ended;
    }
    if (once) {
      const title = `Building ${path.basename(file)}`;
      const show = { location: vscode.ProgressLocation.Window, title };
      const built = await vscode.window.withProgress(show, () => build(program, file));
      if (!built.program) {
        vscode.window.showErrorMessage(built.trouble);
        return;
      }
      program = built.program;
    }
    // With no folder open, VS Code starts programs only in the home folder. So this uses full paths.
    const opened = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file));
    const [folder, name] = [path.dirname(file), path.basename(path.dirname(file))];
    let [title, args] = [`${name} (no window)`, ['run', file]];
    if (window) [title, args] = [name, ['run', '--scene', path.join(folder, 'main.scene'), '--result', resultFile('run')]];
    if (once) [title, args] = [path.basename(file), []];
    // A program looks for files such as `level.txt` where it runs, so that is its own folder when VS Code allows it.
    const cwd = opened ? (once ? folder : opened.uri.fsPath) : os.homedir();
    const task = new vscode.Task(
      { type: 'noira', file },
      opened ?? vscode.TaskScope.Global,
      title,
      'Noira',
      new vscode.ProcessExecution(program, args, { cwd }),
    );
    task.presentationOptions = { clear: true, focus: false, panel: vscode.TaskPanelKind.Dedicated };
    running.set(file, await vscode.tasks.executeTask(task));
  };

  const checkGame = async () => {
    const file = await currentFile();
    const mistakes = file && (await checkFile(file));
    if (!file || !mistakes) return;
    if (mistakes.length) vscode.commands.executeCommand('workbench.actions.view.problems');
    else vscode.window.showInformationMessage(`No mistakes in ${path.basename(file)}.`);
  };

  /** @param {vscode.TextDocument} document */
  const onChanged = (document) => {
    const file = gameOf(document);
    if (file && !document.isDirty && vscode.workspace.isTrusted) checkFile(file);
  };

  context.subscriptions.push(
    problems,
    vscode.commands.registerCommand('noira.run', run),
    vscode.commands.registerCommand('noira.check', checkGame),
    vscode.languages.registerColorProvider('noira', colors),
    vscode.workspace.onDidOpenTextDocument((d) => d.languageId === 'noira' && onChanged(d)),
    vscode.workspace.onDidSaveTextDocument(onChanged),
    vscode.workspace.onDidCloseTextDocument((d) => {
      if (d.languageId !== 'noira' || d.uri.scheme !== 'file') return;
      const file = gameOf(d) ?? d.uri.fsPath;
      // The mistakes of a program stay while another of its files is open.
      if (vscode.workspace.textDocuments.some((other) => other !== d && other.languageId === 'noira' && gameOf(other) === file)) return;
      latest.delete(file);
      show(file, []);
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(() => checkOpen()),
    vscode.workspace.onDidChangeConfiguration((e) => e.affectsConfiguration('noira') && checkOpen()),
    vscode.tasks.onDidEndTask((e) => {
      for (const [file, run] of running) if (run === e.execution) running.delete(file);
    }),
  );
  const checkOpen = () => vscode.workspace.textDocuments.filter((d) => d.languageId === 'noira').forEach(onChanged);
  checkOpen();
}

/** Shows a swatch next to `#rrggbb` and `#rrggbbaa`, and lets the color picker change them. */
const colors = {
  /** @param {vscode.TextDocument} document */
  provideDocumentColors(document) {
    return [...document.getText().matchAll(/#([0-9a-f]{6}(?:[0-9a-f]{2})?)(?![0-9a-z])/gi)].map((found) => {
      const [r, g, b, a = 1] = (found[1].match(/../g) ?? []).map((hex) => parseInt(hex, 16) / 255);
      const range = new vscode.Range(document.positionAt(found.index), document.positionAt(found.index + found[0].length));
      return new vscode.ColorInformation(range, new vscode.Color(r, g, b, a));
    });
  },
  /** @param {vscode.Color} color */
  provideColorPresentations({ red, green, blue, alpha }) {
    const parts = alpha < 1 ? [red, green, blue, alpha] : [red, green, blue];
    const hex = parts.map((part) => Math.round(part * 255).toString(16).padStart(2, '0'));
    return [new vscode.ColorPresentation(`#${hex.join('')}`)];
  },
};

/**
 * The game or program that a document belongs to, by its first file. For a scene, those are the rules next to it.
 * @param {vscode.TextDocument} document
 * @returns {string | undefined}
 */
function gameOf(document) {
  if (document.uri.scheme !== 'file') return undefined;
  if (document.languageId === 'noira') return firstOf(document.uri.fsPath);
  if (path.basename(document.uri.fsPath) !== 'main.scene') return undefined;
  return rulesIn(path.dirname(document.uri.fsPath));
}

/**
 * What to install when nothing can check or run a file.
 * @param {string} file
 * @param {{ noira?: string, noir?: string }} programs  The ones that are installed but can't take this file.
 */
function missing(file, { noira, noir }) {
  if (isProgram(file)) return `${path.basename(file)} is a program, not a game. NoirEngine only plays games. Install Noira 0.1.0 or newer to check and run it.`;
  if (noira) return `Your Noira is too old for ${path.basename(file)}. Install 0.1.36 or newer.`;
  if (!noir) return 'Install NoirEngine to check games and run them in a window, or Noira to do it without one.';
  if (isGame(file)) return `Your NoirEngine is too old for ${path.basename(file)}. Update it, or install Noira too.`;
  return `NoirEngine only takes a ${MAIN.join(', ').replace(/, (?=[^,]*$)/, ' or ')} with a main.scene next to it. Install Noira for other files.`;
}

function openHelp() {
  vscode.env.openExternal(vscode.Uri.parse(HELP));
}

module.exports = { activate };
