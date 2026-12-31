# PlainDo Quick Capture for Chrome and Firefox

Right-click to save a page to your GTD.txt Inbox or save selected text as a Markdown note linked from the Inbox.

Chrome saves the title and the page address on one line, using the GTD.txt `url:` field:

```text
2026-12-21 How to plan a workshop url:https://example.com/workshop
```

**You need:** a folder with an `inbox.txt` file in UTF-8. The file can be empty.

[Chrome](#chrome) · [Firefox](#firefox) · [How to use it](#how-to-use-it) · [Uninstall](#uninstall)

## Chrome

Desktop Chrome 120 or later on Windows, macOS or Linux.

Install [PlainDo Quick Capture from the Chrome Web Store](https://chromewebstore.google.com/detail/plaindo-quick-capture/edjddkfmjdceffmdjailplmdmilgkbkg).

To install from an archive:

1. Download `PlainDo-Quick-Capture-Chrome.zip` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and extract it. The same steps are in `INSTALL.txt` inside the package. Keep the extracted folder, because Chrome uses it every time.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Select **Load unpacked** and choose the extracted folder.

To update an archive installation, replace the files in that folder with the new ones and select **Reload** on the extension card.

## Firefox

Firefox 140 or later on Windows or Linux. There are two parts: a small helper that writes to your `inbox.txt`, and the add-on.

1. Download `PlainDo-Quick-Capture-Firefox-Windows.zip` or `PlainDo-Quick-Capture-Firefox-Linux.tar.gz` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and extract it. The same steps are in `INSTALL.txt` inside the package.
2. Install the helper once:
   - **Windows:** double-click `PlainDo-Capture-Helper.exe`. Windows may warn about an unknown publisher, because the helper is not signed.
   - **Linux:** open a terminal in the extracted folder and run `./plaindo-capture-helper --install`.
3. In Firefox, open `about:addons`, select the gear, then **Install Add-on From File…**. Choose `PlainDo-Quick-Capture-Firefox.xpi` and select **Add**.

Firefox lists permissions for **browsing activity** and **website content**. When you capture a page or selection, the add-on sends its address, title and any selected text to the helper on your computer. The add-on does not send this information over the internet.

To update, do the same steps with the new package.

On Linux, Firefox from Snap or Flatpak may block the helper. If it does, use Firefox from your distribution's packages or from mozilla.org.

## How to use it

### First use

Click the toolbar button to open the settings and choose your PlainDo collection. You only need to do this once. You can also change the folder used for notes.

Chrome may occasionally ask to renew folder access. The capture opens in a small window with its contents intact, including any note you typed, so you can grant access and finish saving. After a successful save, the window closes and you return to the original page.

In both browsers, the window fits the current step. If a browser opens a tab instead, the tab keeps its size. When editing a saved entry in the window, **Cancel** discards your changes and keeps the original entry.

### Save

Right-click to use one of the two actions:

- **Save page to Inbox** immediately adds the date, page title and address to `inbox.txt`. **Edit** on the confirmation expands it on the same page, where you can add a short note to that same entry. There is no time limit: the confirmation stays until you choose **Edit**, close it with **×**, save something else, or leave the page. In the editor, choose **Save**, or close it with **Cancel** or Escape. The website cannot read what you type there. If a site blocks the editor, it opens in a small window instead.
- **Save selection as note** saves the selected text and its source URL as a Markdown file, in `files/clips` by default. Your inbox gets a short entry with a `file:` link to it.

Setup and recovery use a small window, or a tab if the window cannot open. Your text stays there if the save fails, so you can retry.

If another program changes your Inbox during a save, Quick Capture asks you to retry. It skips identical entries. If the helper names a recovery file, compare that file with your Inbox before retrying.

If the note was saved but its Inbox link failed, choose **Add to Inbox**. The link can only be added to the original collection. If you switched collections, choose **Change collection** and reconnect the original folder. For Firefox, keep the helper and the add-on up to date together. If an older helper could not identify the collection, update it and save the same selection again.

### Gmail and Outlook on the web

Open the conversation and right-click to use **Save page to Inbox**. In Chrome, Gmail conversations opened from Inbox, a label or search results use the email subject when Quick Capture recognizes it in the tab title. The saved link keeps the address for that Gmail account and conversation. Reopen it in a browser signed in to the same Gmail account. If the browser only provides a mailbox address, Quick Capture saves the page normally.

Outlook on the web uses the page title and current browser address. To keep an excerpt in Gmail or Outlook, select the text and use **Save selection as note**. The Markdown file keeps the source address, and the Inbox entry links to the file.

## Uninstall

**Chrome:** open `chrome://extensions` and select **Remove** on PlainDo Quick Capture. If you installed from an archive, delete the extracted folder as well.

**Firefox:** open `about:addons` and remove **PlainDo Quick Capture**. Then remove the helper:

- **Windows:** open **Settings → Apps**, find **PlainDo Capture Helper** and select **Uninstall**.
- **Linux:** run `~/.local/share/plaindo-capture-helper/plaindo-capture-helper --uninstall` in a terminal.

Your `inbox.txt` and your notes stay as they are. Thunderbird uses the same helper, so keep it if you also use Quick Capture there.

## Build from source

Run `npm ci`, then `npm test` and `npm run build`. The extensions are in `chrome/dist` and `firefox/dist`.

On Windows, run [`package-windows.ps1`](package-windows.ps1). The [helper](../plaindo-capture-helper/README.md) needs Rust. To package Firefox for distribution, run the script again with `-SignedXpi <file>` after Mozilla signs the add-on.

## License

MIT. See `LICENSE`, and `CORE-LICENSE.txt` for the PlainDo Core license. Both files are included in each extension package.
