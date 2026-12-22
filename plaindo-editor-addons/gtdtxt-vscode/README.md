# GTD.txt for VS Code

**See what matters in your list at a glance.** Priorities, projects, contexts, due dates and links each get their own color, in light and dark themes. Ordinary text keeps the color of your theme.

![A GTD.txt list in VS Code with colored priorities, tags, dates and links.](../../assets/readme/vscode-syntax.webp)

## Install

For desktop VS Code 1.74 or later and RSCode, on Windows, macOS and Linux. Tested on Windows.

In VS Code, install [GTD.txt from the Marketplace](https://marketplace.visualstudio.com/items?itemName=plaindo.gtdtxt-vscode). It then updates by itself.

To install from a file, for example in RSCode:

1. Download the `gtdtxt-vscode-….vsix` file from [Releases](https://github.com/herenowgr/PlainDO-addons/releases).
2. In VS Code, open the Extensions view (`Ctrl+Shift+X`, or `Cmd+Shift+X` on macOS).
3. Select **…** at the top of the view, then **Install from VSIX…**, and choose the file.

Reload VS Code if it asks. You can then delete the `.vsix` file.

## Check that it works

1. In an empty test folder, create a file named `inbox.txt` and open it in VS Code.
2. Look at the right side of the status bar at the bottom. It should say **GTD.txt**.
3. Paste this made-up example:

   ```text
   2026-01-15 Review the sample notes +Project @computer file:notes/sample.txt
   ```

`+Project`, `@computer`, and `file:notes/sample.txt` should each have their own color. The date at the start is a muted gray on purpose: leading dates are record metadata, so they stay quieter than the task itself.

The `file:` color only marks the link. The sample file does not need to exist.

## Which files are recognized

These filenames work automatically: `inbox.txt`, `todo.txt`, `projects.txt`, `waitingfor.txt`, `somedaymaybe.txt`, `ticklers.txt`, `reference.txt`, `horizons.txt`, `done.txt`, and the optional `contexts.txt`.

For a list with another name, run **Change Language Mode** from the Command Palette and select **GTD.txt**.

## Technical details

- **How it colors:** the extension uses text decorations, not a TextMate grammar. The rules come from [`@plaindo/gtdtxt-core`](https://github.com/herenowgr/PlainDo-core), the same parser as the PlainDo app.
- **Change a color:** set `gtdtxt.priority`, `gtdtxt.project`, `gtdtxt.context`, `gtdtxt.due`, `gtdtxt.planning`, `gtdtxt.link` or `gtdtxt.metadata` under `workbench.colorCustomizations`.
- **Your files:** the extension only reads the open text. It never changes your lists and does not use the network.

## Uninstall

Open the Extensions view, find **GTD.txt** and select **Uninstall**. Your lists stay as they are.

## Build from source

In this directory within PlainDo-addons, run `npm ci` and then `npm run build`. To try the build in a separate VS Code window, run `code --extensionDevelopmentPath=dist`.

## License

[MIT](LICENSE). `Core-LICENSE.txt` in the package has the license of the bundled [PlainDo Core](https://github.com/herenowgr/PlainDo-core).
