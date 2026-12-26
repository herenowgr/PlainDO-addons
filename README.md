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

The add-ons save pages, emails and Telegram messages to your [GTD.txt](https://plaindo.eu/gtd-txt) Inbox. Editor add-ons highlight priorities, project tags, contexts, dates and the level markers in `horizons.txt`. Notes and attachments are saved as separate files.

The add-ons use no PlainDo account, server or tracking. **Only Telegram requires the PlainDo app.**

![Public GTD.txt sample actions in Obsidian, including Choose tiles with +kitchen and @home.](assets/readme/obsidian-syntax.webp)

## Capture into your Inbox

| Add-on | What it does | Systems |
| --- | --- | --- |
| [**Chrome**](plaindo-browser-addons/README.md#chrome) | Right-click to save a page, or selected text as a note | Windows, macOS, Linux |
| [**Firefox**](plaindo-browser-addons/README.md#firefox) | Right-click to save a page, or selected text as a note | Windows, Linux |
| [**Thunderbird**](plaindo-thunderbird/README.md) | Save one or more emails from the right-click menu, with links back to the messages | Windows, Linux |
| [**MailCraft**](plaindo-mailcraft/README.md) | Save the selected email to Inbox with a keyboard shortcut and get confirmation | Windows, Linux (experimental) |
| [**Telegram**](plaindo-telegram/README.md) | Send text, voice messages, photos, PDFs or MP4 videos to your own bot | PlainDo for Android and Windows |

## Work with your lists

| Add-on | What it does | Systems |
| --- | --- | --- |
| [**Obsidian**](plaindo-obsidian/README.md) | Highlighting, tag completion and renaming, links, syntax checks | Windows, macOS, Linux |
| [**VS Code and RSCode**](plaindo-editor-addons/gtdtxt-vscode/README.md) | Syntax highlighting | Windows, macOS, Linux |
| [**Vim and Neovim**](plaindo-editor-addons/vim/README.md) | Colors | Windows, macOS, Linux |
| [**Emacs**](plaindo-editor-addons/emacs/README.md) | Colors | Windows, macOS, Linux |
| [**Notepad++**](plaindo-editor-addons/notepadpp/README.md) | Colors | Windows |

## Install

Install [PlainDo Quick Capture from the Chrome Web Store](https://chromewebstore.google.com/detail/plaindo-quick-capture/edjddkfmjdceffmdjailplmdmilgkbkg).

For add-ons distributed as archives, use the release packages.

1. Open [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and download the package for your app.
2. Extract it and open `INSTALL.txt`. It has the steps to install and to remove the add-on.

Install the single VS Code `.vsix` file using the [VS Code guide](plaindo-editor-addons/gtdtxt-vscode/README.md#install). Follow the [Telegram guide](plaindo-telegram/README.md) to create a bot and send your first message.

Firefox, Thunderbird and MailCraft use the [PlainDo Capture Helper](plaindo-capture-helper/README.md) to write to your Inbox.

## License

[MIT](LICENSE). Each add-on has a copy. The packages also include the licenses of the libraries they use:

| Library | Used in | License file in the package |
| --- | --- | --- |
| [PlainDo Core](https://github.com/herenowgr/PlainDo-core), MIT | Chrome, Firefox, Obsidian, VS Code | `CORE-LICENSE.txt` (`Core-LICENSE.txt` in VS Code) |
| The Rust libraries of the capture helper | Firefox, Thunderbird, MailCraft | `THIRD-PARTY-LICENSES.txt` |
