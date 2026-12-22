# GTD.txt syntax add-ons

These add-ons recognize the canonical GTD.txt list names and highlight the records they contain. Use the editor-specific installation instructions.

| Editor | Target platforms | Add-on |
|---|---|---|
| Emacs | Windows, macOS, Linux | [GTD.txt mode](emacs/README.md) |
| Vim / Neovim | Windows, macOS, Linux | [GTD.txt syntax package](vim/README.md) |
| Notepad++ | Windows | [GTD.txt highlighting](notepadpp/README.md) |
| VS Code / RSCode desktop | Windows, macOS, Linux | [GTD.txt extension](gtdtxt-vscode/README.md) |
| Obsidian desktop | See the install guide | [GTD.txt list editor](../plaindo-obsidian/README.md) |

Priority, project tags, context tags, and due dates use the PlainDo desktop light colors and the shared dark colors. Planning values (`est:`, `rec:`, `t:` and reserved energy tags) use green. Links and record relationships share a separate role from other metadata. The add-ons recognize the nine canonical list filenames and the optional `contexts.txt` catalog. In that catalog, each valid standalone `@context` uses the context color. The [shared highlighting source](../plaindo-shared-syntax/highlighting.mjs) records the light and dark palette values.

All of them are available under the [MIT license](../LICENSE).
