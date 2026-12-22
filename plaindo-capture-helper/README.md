# PlainDo Capture Helper

Firefox and Thunderbird do not let an add-on write to your files. This small program does it for them: it takes what you save in Quick Capture and adds it to your local `inbox.txt`. The same helper also connects to MailCraft, which has no add-ons of its own. You install it once.

To install, use or remove it, follow the guide of your add-on:

- [Quick Capture for Firefox](../plaindo-browser-addons/README.md#firefox)
- [Quick Capture for Thunderbird](../plaindo-thunderbird/README.md#install)
- [Quick Capture for MailCraft](../plaindo-mailcraft/README.md#install)

## What it does

- It writes only to the collection folder you choose, and only when you save something.
- It does not use the network. For MailCraft it connects only to the MailCraft window on the same computer. It does not need administrator rights.
- It adds a line without changing the rest of your `inbox.txt`. If the file changes while it saves, it stops and asks you to try again.

## Technical details

The helper is written in Rust and answers one [native messaging](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Native_messaging) request each time it starts. The same source covers Windows, Linux and macOS. The packages cover Windows x64 and Linux x64. macOS has not been built or tested yet.

```sh
cargo build --release
node --test "test/*.test.mjs"
```

A request is JSON with a 4-byte length before it, up to 900,000 bytes. For the add-ons, the operations are `getCollection`, `connectCollection`, `chooseNoteFolder` and `quickSave` for Firefox, and `getCollection`, `connectCollection` and `saveThunderbird` for Thunderbird. Each application can reach only its own operations, and the folder path never goes back to the add-on.

For MailCraft, `--mailcraft save`, `open <Message-ID> [subject]`, `status`, `on [keys]` and `off` print one JSON answer. `on` and `off` add and remove the Windows shortcut. The helper asks the window to prove that it wrote the key before it sends the key, as MailCraft's [control protocol](https://github.com/UCSLabs/mailcraft/blob/v0.18.0/docs/control-protocol.md) describes.

To save, the helper takes a lock, writes the complete new Inbox to a temporary file next to it, checks that the Inbox has not changed, and then puts the new file in its place. Symbolic links, paths outside `files` and files that are not UTF-8 are refused.

`build.ps1` builds the Windows and Linux programs that the add-on packages include. `--install` and `--uninstall` register and remove the helper for the current user:

| | Windows | Linux |
| --- | --- | --- |
| Helper | `%LOCALAPPDATA%\PlainDoCaptureHelper` | `~/.local/share/plaindo-capture-helper` |
| Registration | `HKCU\Software\Mozilla\NativeMessagingHosts` | `~/.mozilla/native-messaging-hosts` |
| Chosen folder | `%LOCALAPPDATA%\PlainDoQuickCapture`, `PlainDoThunderbirdCapture` and `PlainDoMailCraftCapture` | `~/.config/plaindo-capture-helper` |
| MailCraft shortcut | `Save MailCraft email to PlainDo` in the Start menu | Set by you in the desktop settings |

Installing on Windows replaces the earlier separate helpers for Firefox and Thunderbird and keeps the folder you chose. Uninstalling removes everything in the table and leaves the collection as it is.

## License

MIT. `THIRD-PARTY-LICENSES.txt` in each package lists the libraries.
