'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');
const { underline } = require('./mistakes');
const { MAIN, find, check, isGame, playable, rulesIn } = require('./programs');

const HELP = 'https://github.com/kynthesis/noira-vscode#install';

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  const problems = vscode.languages.createDiagnosticCollection('noira');
  /** The number of the latest check of each file, so that a slow older one can't replace it. @type {Map<string, number>} */
  const latest = new Map();
  /** The games that run now, by file. @type {Map<string, vscode.TaskExecution>} */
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
   * Checks a saved file and underlines its mistakes.
   * @param {string} file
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
    if (!mistakes) tellOnce(`${missing(file, found.noir)} Until then, mistakes in this file won't be underlined.`);
    return mistakes;
  };

  /**
   * @param {string} file
   * @param {import('./mistakes').Mistake[]} mistakes
   */
  const show = async (file, mistakes) => {
    for (const [scene, uri] of /** @type {const} */ ([[false, vscode.Uri.file(file)], [true, sceneOf(file)]])) {
      const here = mistakes.filter((m) => m.scene === scene);
      if (!here.length) {
        problems.delete(uri);
        continue;
      }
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

  /** The Noira file of the open editor, saved together with its scene. Says so if there is none. */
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

  const runGame = async () => {
    const file = await currentFile();
    if (!file) return;
    const { noira, noir } = programs();
    const window = noir && (await playable(noir, file));
    const program = window ? noir : noira;
    if (!program) {
      if ((await vscode.window.showErrorMessage(missing(file, noir), 'How to Install')) === 'How to Install') openHelp();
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
    // With no folder open, VS Code starts programs only in the home folder. So this uses full paths.
    const opened = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file));
    const args = window ? ['run', '--scene', sceneOf(file).fsPath, '--result', resultFile('run')] : ['run', file];
    const name = path.basename(path.dirname(file));
    const task = new vscode.Task(
      { type: 'noira', file },
      opened ?? vscode.TaskScope.Global,
      window ? name : `${name} (no window)`,
      'Noira',
      new vscode.ProcessExecution(program, args, { cwd: opened?.uri.fsPath ?? os.homedir() }),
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
    vscode.commands.registerCommand('noira.run', runGame),
    vscode.commands.registerCommand('noira.check', checkGame),
    vscode.languages.registerColorProvider('noira', colors),
    vscode.workspace.onDidOpenTextDocument((d) => d.languageId === 'noira' && onChanged(d)),
    vscode.workspace.onDidSaveTextDocument(onChanged),
    vscode.workspace.onDidCloseTextDocument((d) => {
      if (d.languageId !== 'noira' || d.uri.scheme !== 'file') return;
      latest.delete(d.uri.fsPath);
      show(d.uri.fsPath, []);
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
 * The Noira file that a document belongs to: itself, or the one next to a scene.
 * @param {vscode.TextDocument} document
 * @returns {string | undefined}
 */
function gameOf(document) {
  if (document.uri.scheme !== 'file') return undefined;
  if (document.languageId === 'noira') return document.uri.fsPath;
  if (path.basename(document.uri.fsPath) !== 'main.scene') return undefined;
  return rulesIn(path.dirname(document.uri.fsPath));
}

/**
 * What to install when nothing can check or run a file.
 * @param {string} file
 * @param {string | undefined} noir  NoirEngine, if it's installed but can't take this file.
 */
function missing(file, noir) {
  if (!noir) return 'Install NoirEngine to check games and run them in a window, or Noira to do it without one.';
  if (isGame(file)) return `Your NoirEngine is too old to read ${path.basename(file)}. Update it, or install Noira too.`;
  return `NoirEngine only takes a ${MAIN.join(', ').replace(/, (?=[^,]*$)/, ' or ')} with a main.scene next to it. Install Noira for other files.`;
}

/** @param {string} file */
function sceneOf(file) {
  return vscode.Uri.file(path.join(path.dirname(file), 'main.scene'));
}

function openHelp() {
  vscode.env.openExternal(vscode.Uri.parse(HELP));
}

module.exports = { activate };
