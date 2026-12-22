# Noira for VS Code

VS Code extension for [Noira](https://github.com/kynthesis/Noira), the AI-first game language made for [NoirEngine](https://github.com/kynthesis/NoirEngine).

- Works with `.na` files, and with the longer endings `.noi` and `.noira`.
- Colors for the whole language, for games and for programs with `fn main()`, and a swatch next to each color such as `#4cb05a`.
- Two-space indentation. A new line after `if`, `for`, `while`, `spawn` and the like is indented for you, and blocks fold.
- Mistakes are underlined when you open or save a file, in `main.scene` and the files a program uses too.
- The play button at the top right, or F5, saves the game or program and runs it. If it has mistakes, they are listed instead.
- The Noira cat as the icon of Noira files, if your icon theme has none for them.

## Install

Search for **Noira** in the Extensions view of VS Code, or run this:

```
code --install-extension noirmoon.noira-vscode
```

Colors work right away. To check and run games, install at least one of these. Both need [Rust](https://rustup.rs).

**NoirEngine** v0.0.162 or newer opens the game in a window and knows every component. Versions v0.0.150 to v0.0.161 work too, but they only play a `main.noira`. Its [quick start](https://github.com/kynthesis/NoirEngine#quick-start) shows how to install the `noir` program.

**Noira** alone checks files, and runs a game without a window:

```
cargo install noira
```

If you have both, the extension uses NoirEngine for a `main.na`, `main.noi` or `main.noira` with a `main.scene` next to it, and Noira for any other file. If a folder has more than one of the three, NoirEngine plays the first in that order. The extension also uses Noira when your NoirEngine is too old to read the file. `noira check` doesn't know all of NoirEngine's components yet. When a file uses one of the others, you get a hint instead of wrong errors.

## Programs

A file with `fn main()` is a program that runs once, not a game. Programs need `noira` 0.0.31 or newer. To update it, run `cargo install noira` again. NoirEngine only plays games.

The play button builds the program with `noira build` and runs it in the terminal. The build goes in a `build` folder next to your file, so you may want to add that folder to your `.gitignore`. You can also press play in a file that the program takes in with `use`.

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

`samples` has three small games: `lamp` (`main.na`), `stars` (`main.noi`) and `tag` (`main.noira`). Open one to see the colors, or press play to try it. `lamp` uses nearly everything that games have. `test/program` is a small program with nearly everything that only programs have.

The tests that check real games are skipped when `noira` or `noir` isn't installed. `npm run package` makes the `.vsix` file.

Every push to `main` runs the tests on GitHub and then publishes the version in `package.json` to the Marketplace. So change the version before you push. If that version is already published, nothing goes out. To download the `.vsix` file, open the latest **Publish** run in the Actions tab.

## Sponsor

If the extension is useful to you, you can [sponsor its development on GitHub](https://github.com/sponsors/kynthesis).

## License

[Apache 2.0](https://github.com/kynthesis/noira-vscode/blob/main/LICENSE)
