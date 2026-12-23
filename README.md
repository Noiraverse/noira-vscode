# Noira for VS Code

VS Code extension for [Noira](https://github.com/Noiraverse/Noira), the AI-first game language made for [NoirEngine](https://github.com/Noiraverse/NoirEngine).

- Works with `.na` files, and with the longer endings `.noi` and `.noira`.
- Colors for the whole language, for games and for programs with `fn main()`, and a swatch next to each color such as `#4cb05a`.
- Two-space indentation. A new line after `if`, `for`, `while`, `spawn` and the like is indented for you, and blocks fold.
- Mistakes are underlined when you open or save a file, in `main.scene` and other files of the game or program too.
- The play button at the top right, or F5, saves the game or program and runs it. If it has mistakes, they are listed instead.
- The Noira cat as the icon of Noira files, if your icon theme has none for them.

## Install

Search for **Noira** in the Extensions view of VS Code, or run this:

```
code --install-extension noirmoon.noira-vscode
```

Colors work right away. To check and run games, install at least one of these.

**NoirEngine** v0.0.162 or newer opens the game in a window and knows every component. Versions v0.0.150 to v0.0.161 work too, but they only play a `main.noira`. Download the file for your system from [its releases](https://github.com/Noiraverse/NoirEngine/releases) and put it in a folder on your `PATH` as `noir.exe` on Windows or `noir` elsewhere. Or set its full path in `noira.noirPath`.

**Noira** alone checks files, and runs a game without a window. It needs nothing else. Download the file for your system from the [latest release](https://github.com/Noiraverse/Noira/releases/latest):

- **Windows:** `noira.exe`
- **Linux:** `noira`, or `noira-linux-arm` for ARM processors
- **Mac:** `noira-mac` for Apple processors, or `noira-mac-intel`

Put it in a folder on your `PATH` as `noira.exe` on Windows or `noira` elsewhere. Or leave it where it is and set its full path in `noira.noiraPath`. On Linux and Mac, run `chmod +x` on it first. Windows or macOS may warn you, because the files aren't signed. The release page explains how to open it on a Mac.

If you installed Noira with Cargo before, run `cargo uninstall noira`, so that the extension doesn't find the old version first. Cargo only has versions up to 0.0.

If you have both, the extension uses NoirEngine for a `main.na`, `main.noi` or `main.noira` with a `main.scene` next to it, and Noira for any other file. If a folder has more than one of the three, NoirEngine plays the first in that order. The extension also uses Noira when your NoirEngine is too old to read the file. `noira check` doesn't know all of NoirEngine's components yet. When a file uses one of the others, you get a hint instead of wrong errors.

## Programs

A file with `fn main()` is a program that runs once, not a game. Programs need `noira`, best in version 0.1.0 or newer. NoirEngine only plays games.

The play button builds the program with `noira build` and runs it in the terminal. The build goes in a `build` folder next to your file, so you may want to add that folder to your `.gitignore`.

## More than one file

When a game or program takes in other files with `use`, mistakes are underlined in those too, also in the folder `libraries`. Pressing play in one of them runs the game or program it belongs to. For games, this needs NoirEngine v0.0.212 or Noira 0.1.36, or newer.

## While a game runs

NoirEngine and Noira both load your changes when you save, so you don't have to run the game again. Pressing play a second time starts it over.

## Settings

The extension finds both programs in your `PATH` and in Cargo's folder. If yours are somewhere else, set the full path:

| Setting | Program |
| --- | --- |
| `noira.noirPath` | NoirEngine's `noir` |
| `noira.noiraPath` | `noira` |

In a folder you haven't marked as trusted, VS Code shows the colors but doesn't check or run anything.

## Work on the extension

```
npm install
npm test
npm run package
```

`samples` has three small games: `lamp` (`main.na`), `stars` (`main.noi`) and `tag` (`main.noira`). Open one to see the colors, or press play to try it. `lamp` uses nearly everything that games have. `test/program` is a small program with much of what only programs have, and `test/game` is a game with libraries.

The tests that check real games are skipped when `noira` or `noir` isn't installed. `npm run package` makes the `.vsix` file.

Every push to `main` runs the tests on GitHub and then publishes the version in `package.json` to the Marketplace. So change the version before you push. If that version is already published, nothing goes out. To download the `.vsix` file, open the latest **Publish** run in the Actions tab.

## Sponsor

If the extension is useful to you, you can [sponsor its development on GitHub](https://github.com/sponsors/kynthesis).

## License

[Apache 2.0](https://github.com/Noiraverse/noira-vscode/blob/main/LICENSE)
