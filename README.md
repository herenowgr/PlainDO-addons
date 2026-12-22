<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/plaindo-horizontal-dark.png">
    <img src="assets/readme/plaindo-horizontal-light.png" alt="PlainDo" width="316">
  </picture>
</p>

<h1 align="center">PlainDo Add-ons</h1>

<p align="center">
  <strong>Capture from the web and your inbox. Work with your lists in the editor you already use.</strong>
</p>

<p align="center">
  <a href="https://github.com/herenowgr/PlainDO-addons/releases">Download</a> ·
  <a href="#install">Install</a> ·
  <a href="https://plaindo.eu">PlainDo website</a>
</p>

**Something catches your eye on the web, in an email or on the go. One click or one message, and it waits in your Inbox.** Later you open the same lists in Obsidian, VS Code or Vim, with every project, context and due date in its own color.

Everything stays in plain text files on your computer. There is no PlainDo account, no PlainDo server and no tracking. The add-ons work directly with your [GTD.txt](https://plaindo.eu/gtd-txt) files, and **the PlainDo app is optional**. Only Telegram needs the app.

![A GTD.txt list in Obsidian with colored priorities, projects, contexts and due dates.](assets/readme/obsidian-syntax.webp)

## Capture into your Inbox

| Add-on | What it does | Systems |
| --- | --- | --- |
| [**Chrome**](plaindo-browser-addons/README.md#chrome) | Right-click to save a page, or selected text as a note | Windows, macOS, Linux. Tested on Windows. |
| [**Firefox**](plaindo-browser-addons/README.md#firefox) | The same as Chrome | Windows, Linux |
| [**Thunderbird**](plaindo-thunderbird/README.md) | Save an open email as a line that leads back to the message | Windows, Linux |
| [**MailCraft**](plaindo-mailcraft/README.md) | Save the selected email with a keyboard shortcut | Windows. Linux is built but not tested. |
| [**Telegram**](plaindo-telegram/README.md) | Send a text or voice message to your own bot | PlainDo for Android and Windows |

## Work with your lists

| Add-on | What it does | Systems |
| --- | --- | --- |
| [**Obsidian**](plaindo-obsidian/README.md) | Colors, tag completion and renaming, links, syntax checks | Windows, macOS, Linux. Tested on Windows. |
| [**VS Code and RSCode**](plaindo-editor-addons/gtdtxt-vscode/README.md) | Colors | Windows, macOS, Linux. Tested on Windows. |
| [**Vim and Neovim**](plaindo-editor-addons/vim/README.md) | Colors | Windows, macOS, Linux |
| [**Emacs**](plaindo-editor-addons/emacs/README.md) | Colors | Windows, macOS, Linux |
| [**Notepad++**](plaindo-editor-addons/notepadpp/README.md) | Colors | Windows |

## Install

1. Open [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and download the package for your app.
2. Extract it and open `INSTALL.txt`. It has the steps to install and to remove the add-on.

Two are different. The VS Code `.vsix` is a single file, so follow the [VS Code guide](plaindo-editor-addons/gtdtxt-vscode/README.md#install). Telegram has nothing to download: the [Telegram guide](plaindo-telegram/README.md) takes you from creating a bot to your first message.

Each add-on page above has the same steps, if you want to read them first.

## Technical details

- **Format:** a collection is a folder with nine UTF-8 lists, such as `inbox.txt` and `todo.txt`, and an optional `contexts.txt`. The [GTD.txt protocol](https://github.com/herenowgr/GTD.txt) defines the syntax.
- **Shared rules:** the Chrome, Obsidian and VS Code add-ons use [`@plaindo/gtdtxt-core`](https://github.com/herenowgr/PlainDo-core), the same parser as the PlainDo app. Vim, Emacs and Notepad++ use native patterns that follow the same tokens.
- **Shared colors:** one [palette](plaindo-shared-syntax/highlighting.mjs) with light and dark values for priority, project, context, due, planning, link and metadata.
- **Writing to files:** Chrome writes through the File System Access API. Firefox, Thunderbird and MailCraft have no such API, so they use a small [native helper](plaindo-capture-helper/README.md) written in Rust.
- **Safe saves:** the capture add-ons check that the Inbox has not changed before they replace it, skip a line that is already there, and keep the rest of the file as it was.

| Folder | Contents |
| --- | --- |
| `plaindo-browser-addons` | Chrome and Firefox |
| `plaindo-thunderbird` | Thunderbird |
| `plaindo-mailcraft` | Guide and package for MailCraft |
| `plaindo-telegram` | Guide for Telegram, which is built into the PlainDo app |
| `plaindo-capture-helper` | Native helper for Firefox, Thunderbird and MailCraft |
| `plaindo-obsidian` | Obsidian |
| `plaindo-editor-addons` | VS Code, Vim, Emacs, Notepad++ |

Each add-on page explains how to build it from source.

## License

[MIT](LICENSE). Each add-on has a copy. The packages also include the licenses of the libraries they use:

| Library | Used in | License file in the package |
| --- | --- | --- |
| [PlainDo Core](https://github.com/herenowgr/PlainDo-core), MIT | Chrome, Firefox, Obsidian, VS Code | `CORE-LICENSE.txt` |
| The Rust libraries of the capture helper | Firefox, Thunderbird, MailCraft | `THIRD-PARTY-LICENSES.txt` |
