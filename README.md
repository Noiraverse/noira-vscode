# Noira for VS Code

VS Code extension for [Noira](https://github.com/Noiraverse/Noira), an AI-first, general-purpose programming language. It also runs the games you write in Noira with [NoirEngine](https://github.com/Noiraverse/NoirEngine).

- Works with `.na` files. Games can also end in `.noi` or `.noira`.
- Colors for the whole language, for programs and for games, and a swatch next to each color such as `#4cb05a`.
- Two-space indentation. A new line after `if`, `for`, `while`, `spawn` and the like is indented for you, and blocks fold.
- Mistakes are underlined when you open or save a file, in `main.scene` and other files of the game or program too.
- The play button at the top right, or F5, saves the game or program and runs it. If it has mistakes, they are listed instead.
- The Noira cat as the icon of Noira files, if your icon theme has none for them.

## Install

Search for **Noira** in the Extensions view of VS Code, or run this:

```
code --install-extension noirmoon.noira-vscode
```

Colors work right away. To check and run your files, install what you need:

- **Noira** 0.2.5 or newer for programs, which have `fn main()`. If yours are from an older Noira, `noira fix` brings them up to date. Get it from its [latest release](https://github.com/Noiraverse/Noira/releases/latest).
- **NoirEngine** v0.0.219 or newer for games, which have `on tick`. Get it from [its releases](https://github.com/Noiraverse/NoirEngine/releases). It downloads the Noira it needs by itself.

Each is a single file, for Windows only for now. Put it in a folder on your `PATH`, or leave it where it is and set its full path in the [settings](#settings). Windows may warn you, because the files aren't signed.

If you installed Noira with Cargo before, run `cargo uninstall noira`, so that the extension doesn't find the old version first.

## Programs

The play button builds the program with `noira build` and runs it in the terminal. The build goes in a `build` folder next to your file, so you may want to add that folder to your `.gitignore`.

## Games

NoirEngine plays a `main.na`, `main.noi` or `main.noira` with a `main.scene` next to it. If a folder has more than one of the three, it plays the first in that order. The play button opens the game in a window.

NoirEngine loads your changes when you save, so you don't have to run the game again. Pressing play a second time starts it over.

## More than one file

When a game or program takes in other files with `use`, mistakes are underlined in those too, also in the folder `libraries`. Pressing play in one of them runs the game or program it belongs to.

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
