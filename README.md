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

For Firefox, use the helper that comes with the add-on. If a note was saved but its Inbox link failed, reconnect the original collection before retrying. Firefox, Thunderbird and MailCraft share a helper that checks for concurrent Inbox edits.

Thunderbird reports new saves, duplicates and skipped emails separately. With Capture Helper 0.4.3, you can choose or change the MailCraft Inbox folder under **Settings → Add-ons → MailCraft** in PlainDo for Windows. The helper remembers the local number of each recently captured MailCraft email so you can rename the task and still open the original.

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

In Chrome and Firefox, Quick Capture opens a compact window for setup and retries. You can [cancel an edit](plaindo-browser-addons/README.md#first-use) and keep the original Inbox entry.

For add-ons distributed as archives, use the release packages.

1. Open [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and download the package for your app.
2. Extract it and open `INSTALL.txt`. It has the steps to install and to remove the add-on.

Install the single VS Code `.vsix` file using the [VS Code guide](plaindo-editor-addons/gtdtxt-vscode/README.md#install). Follow the [Telegram guide](plaindo-telegram/README.md) to create a bot and send your first message.

Firefox, Thunderbird and MailCraft use the [PlainDo Capture Helper](plaindo-capture-helper/README.md) to write to your Inbox.

## Capture checks

Use a temporary profile and a test collection. Try each host separately on the system you use. Keep the helper installed until you finish testing Firefox, Thunderbird and MailCraft. After removal, reopen the collection and check that the Inbox and its linked files are unchanged.

| Host and system | Install | Try it | Remove |
| --- | --- | --- | --- |
| Chrome · Windows, macOS, Linux | [Quick Capture](plaindo-browser-addons/README.md#chrome) | [Save selected text](plaindo-browser-addons/README.md#save) and follow the Inbox link to the [note](plaindo-browser-addons/test/inbox.test.js). | [Extension](plaindo-browser-addons/README.md#uninstall) |
| Firefox · Windows, Linux | [Extension and helper](plaindo-browser-addons/README.md#firefox) | [Choose both folders](plaindo-browser-addons/README.md#first-use) and save a page twice. Check for [one entry](plaindo-capture-helper/test/helper.test.mjs). | [Extension and helper](plaindo-browser-addons/README.md#uninstall) |
| Thunderbird · Windows, Linux | [Extension and helper](plaindo-thunderbird/README.md#install) | [Save several messages](plaindo-thunderbird/README.md#save-an-email), then repeat. Check the [saved, skipped and duplicate counts](plaindo-thunderbird/test/setup-ui.test.mjs). On Windows, open a saved message from PlainDo. | [Extension and helper](plaindo-thunderbird/README.md#uninstall) |
| MailCraft · Windows, Linux (experimental) | [Windows](plaindo-mailcraft/README.md#windows) or [Linux](plaindo-mailcraft/README.md#linux-experimental) | [Press the shortcut](plaindo-mailcraft/README.md#save-an-email), choose the Inbox folder and repeat on the same day. Check for one entry and two different confirmations. | [Shortcut and helper](plaindo-mailcraft/README.md#uninstall) |
| Telegram · PlainDo for Android and Windows | [Connect a test bot](plaindo-telegram/README.md#2-connect-the-bot-to-plaindo) | [Send a message](plaindo-telegram/README.md#3-send-your-first-message) and a photo. Open the photo from the Inbox. | [Disconnect](plaindo-telegram/README.md#disconnect) |

### Editor checks

Use a copy of `inbox.txt` containing `Buy paint +kitchen @shop`. After removing the add-on, restart the editor and reopen the same file. Check that the text is intact and the add-on is inactive.

| Host and system | Install | Try it | Remove |
| --- | --- | --- | --- |
| Obsidian desktop · Windows, macOS, Linux | [Vault plugin](plaindo-obsidian/README.md#install) | [Complete a project tag](plaindo-obsidian/README.md#complete-find-and-rename-tags) and find its next occurrence. | [Plugin](plaindo-obsidian/README.md#uninstall) |
| VS Code and RSCode desktop · Windows, macOS, Linux | [VSIX](plaindo-editor-addons/gtdtxt-vscode/README.md#install) | [Check the language mode and colors](plaindo-editor-addons/gtdtxt-vscode/README.md#check-that-it-works) in each editor. | [Extension](plaindo-editor-addons/gtdtxt-vscode/README.md#uninstall) |
| Vim and Neovim · Windows, macOS, Linux | [Syntax files](plaindo-editor-addons/vim/README.md#install) | Check file detection and [project and context colors](plaindo-editor-addons/vim/test/syntax.vim) in each editor. | [Syntax files](plaindo-editor-addons/vim/README.md#uninstall) |
| Emacs · Windows, macOS, Linux | [GTD.txt mode](plaindo-editor-addons/emacs/README.md#install) | Check that [the mode starts](plaindo-editor-addons/emacs/README.md#which-files-are-recognized) and highlights both tags. | [Mode and startup entry](plaindo-editor-addons/emacs/README.md#uninstall) |
| Notepad++ · Windows | [PythonScript 3 and the script](plaindo-editor-addons/notepadpp/README.md#install) | Check [both tag colors](plaindo-editor-addons/notepadpp/test_gtdtxt_syntax.py), then switch to an ordinary text file. | [Script and startup entry](plaindo-editor-addons/notepadpp/README.md#uninstall) |

## License

[MIT](LICENSE). Each add-on has a copy. The packages also include the licenses of the libraries they use:

| Library | Used in | License file in the package |
| --- | --- | --- |
| [PlainDo Core](https://github.com/herenowgr/PlainDo-core), MIT | Chrome, Firefox, Obsidian, VS Code | `CORE-LICENSE.txt` (`Core-LICENSE.txt` in VS Code) |
| The Rust libraries of the capture helper | Firefox, Thunderbird, MailCraft | `THIRD-PARTY-LICENSES.txt` |
