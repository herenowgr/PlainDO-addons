# PlainDo Quick Capture for Chrome and Firefox

**Found something worth keeping? Right-click, save, and go on reading.** Quick Capture puts the page in your GTD.txt Inbox, or keeps selected text as a Markdown note with a link to it. You sort it later, when you process your Inbox.

A saved page is one line of plain text:

```text
2026-12-21 How to plan a workshop — https://example.com/workshop
```

**You need:** a folder with an `inbox.txt` file. The file can be empty.

[Chrome](#chrome) · [Firefox](#firefox) · [How to use it](#how-to-use-it) · [Uninstall](#uninstall)

## Chrome

Desktop Chrome 120 or later on Windows, macOS or Linux. Tested on Windows.

1. Download `PlainDo-Quick-Capture-Chrome.zip` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and extract it. The same steps are in `INSTALL.txt` inside the package. Keep the extracted folder, because Chrome uses it every time.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Select **Load unpacked** and choose the extracted folder.

To update, replace the files in that folder with the new ones and select **Reload** on the extension card.

## Firefox

Firefox 140 or later on Windows or Linux. There are two parts: a small helper that writes to your `inbox.txt`, and the add-on.

1. Download `PlainDo-Quick-Capture-Firefox-Windows.zip` or `PlainDo-Quick-Capture-Firefox-Linux.tar.gz` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and extract it. The same steps are in `INSTALL.txt` inside the package.
2. Install the helper once:
   - **Windows:** double-click `PlainDo-Capture-Helper.exe`. Windows may warn about an unknown publisher, because the helper is not signed.
   - **Linux:** open a terminal in the extracted folder and run `./plaindo-capture-helper --install`.
3. In Firefox, open `about:addons`, select the gear, then **Install Add-on From File…**. Choose `PlainDo-Quick-Capture-Firefox.xpi` and select **Add**.

Firefox says that the add-on needs your **browsing activity** and **website content**. This is the address, the title and the selected text of a page, and only when you choose to save it. The add-on gives them to the helper on your computer. Nothing is sent over the internet.

To update, do the same steps with the new package.

On Linux, Firefox from Snap or Flatpak may block the helper. If it does, use Firefox from your distribution's packages or from mozilla.org.

## How to use it

### First use

Click the toolbar button to open the settings and choose your PlainDo collection. You only need to do this once. You can also change the folder used for notes.

Chrome may occasionally ask to renew folder access. The capture opens in a small window with its contents intact, including any note you typed, so you can grant access and finish saving. After a successful save, the window closes and you return to the original page.

### Save

Right-click to use one of the two actions:

- **Save page to Inbox** immediately adds the date and plain `title — URL` to `inbox.txt`. **Edit** on the confirmation expands it on the same page, where you can add a short note to that same entry. There is no time limit: the confirmation stays until you choose **Edit**, close it with **×**, save something else, or leave the page. In the editor, choose **Save**, or close it with **Cancel** or Escape. The website cannot read what you type there. If a site blocks the editor, it opens in a small window instead.
- **Save selection as note** saves the selected text and its source URL as a Markdown file, in `files/clips` by default. Your inbox gets a short entry with a `file:` link to it.

If a note cannot be saved, your text stays in place so you can retry. Setup and recovery open in a small window, or in a tab if the browser cannot open one. It closes after a successful save and returns you to the original page. If a save fails or only partly completes, it stays open so you can retry.

### Gmail and Outlook on the web

Open an email and right-click to use **Save page to Inbox**. Quick Capture saves the page title and the current browser address. When that address points to the message, you can use the saved link to reopen it. To keep an excerpt, select the text and use **Save selection as note**. The Markdown file keeps the source address, and the Inbox entry links to the file.

## Uninstall

**Chrome:** open `chrome://extensions`, select **Remove** on PlainDo Quick Capture, and delete the extracted folder.

**Firefox:** open `about:addons` and remove **PlainDo Quick Capture**. Then remove the helper:

- **Windows:** open **Settings → Apps**, find **PlainDo Capture Helper** and select **Uninstall**.
- **Linux:** run `~/.local/share/plaindo-capture-helper/plaindo-capture-helper --uninstall` in a terminal.

Your `inbox.txt` and your notes stay as they are. Thunderbird uses the same helper, so keep it if you also use Quick Capture there.

## Technical details

| | Chrome | Firefox |
| --- | --- | --- |
| **Extension** | Manifest V3, service worker | Manifest V3, background script |
| **Writes with** | File System Access API | [Native helper](../plaindo-capture-helper/README.md) `eu.plaindo.quick_capture` |
| **Remembers your folder in** | IndexedDB, as a folder handle | A settings file on your computer |
| **Permissions** | `activeTab`, `contextMenus`, `scripting`, `storage` | The same, and `nativeMessaging` |

- **No access to your browsing.** `activeTab` gives access to a page only when you use the add-on on it.
- **Page:** `YYYY-MM-DD title — URL`, with your note at the end if you add one. Words in the title that look like a tag or a field are quoted, so they do not become tags.
- **Selection:** a Markdown file with a title, the source URL and the text, in `files/clips` or another folder inside `files`. The Inbox line has a `file:` link to it.
- **Safe saves:** the Inbox is read again just before it is replaced. If another program changed it, the save stops and asks you to try again. A line that is already there is not added twice. The file must be UTF-8.
- **Network:** the add-on sends nothing over the internet. In Firefox, what you save goes to the helper on the same computer, and Mozilla's rules count this as data that leaves the browser. The manifest therefore declares `browsingActivity` and `websiteContent`.

## Build from source

Run `npm ci`, then `npm test` and `npm run build`. The extensions are in `chrome/dist` and `firefox/dist`.

On Windows, `powershell -NoProfile -File ./package-windows.ps1` makes the packages. The [helper](../plaindo-capture-helper/README.md) needs Rust. Firefox installs only add-ons that Mozilla has signed, so its packages take two runs:

1. The first run makes the Chrome package, the same package for the Chrome Web Store, and the two files for Mozilla, `PlainDo-Quick-Capture-Firefox.xpi` and `PlainDo-Quick-Capture-Firefox-source.zip`.
2. After Mozilla signs the add-on, run it again with `-SignedXpi <file>`. It checks that the signed file has the same contents and makes the Firefox packages.

## License

MIT. See `LICENSE`, and `CORE-LICENSE.txt` for the PlainDo Core license. Both files are included in each extension package.
