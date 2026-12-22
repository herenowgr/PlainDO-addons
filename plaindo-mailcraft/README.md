# PlainDo Quick Capture for MailCraft

**Select an email, press a shortcut, and it waits in your Inbox.** The entry has the subject and a reference that leads back to the original message:

```text
2026-12-22 Contract renewal — Open in MailCraft (mid:abc123@example.org)
```

**You need:** MailCraft 0.18 or later and a folder with an `inbox.txt` file. The file can be empty. PlainDo for Windows adds the setup screen and **Open in MailCraft**.

> [!WARNING]
> **Other programs could read and move your email.** MailCraft has no add-ons, so this uses its control channel, which is off by default. While it is on, any program on your computer that reads the channel's key can read and move your email. MailCraft asks you before it sends or permanently deletes.

## Install

### Windows

1. Download `PlainDo-MailCraft-Windows.zip` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases), extract it and double-click `PlainDo-Capture-Helper.exe`. Windows may warn about an unknown publisher, because the helper is not signed.
2. In ArtCraft Launcher, open MailCraft and select **Launch options…**. Paste `--control 7991 --control-agents-only` and save.
3. Close MailCraft completely and open it from the launcher.
4. In PlainDo, open **Settings → Add-ons**, select **Connect** next to MailCraft and then **Check connection**. Without PlainDo, run `"%LOCALAPPDATA%\PlainDoCaptureHelper\plaindo-capture-helper.exe" --mailcraft on` in Command Prompt.

### Linux

The Linux helper is built from the same source and has not been tested with MailCraft yet.

1. Extract `PlainDo-MailCraft-Linux.tar.gz` and run `./plaindo-capture-helper --install` in that folder.
2. Start MailCraft with `--control 7991 --control-agents-only`.
3. In your desktop's keyboard settings, add a shortcut for this command:

   ```sh
   ~/.local/share/plaindo-capture-helper/plaindo-capture-helper --mailcraft save
   ```

## Save an email

1. Select one email in MailCraft and press **Ctrl+Alt+M**, or the shortcut you chose.
2. The first time, choose the folder with your `inbox.txt`.

In PlainDo for Windows, **Open in MailCraft** under the entry opens the message, also after you move it to another folder. MailCraft must be open.

## Uninstall

1. In PlainDo, open **Settings → Add-ons → MailCraft** and select **Disconnect**.
2. In ArtCraft Launcher, clear the launch options of MailCraft and start it again. This closes the control channel.
3. Remove the helper. On Windows, open **Settings → Apps**, find **PlainDo Capture Helper** and select **Uninstall**. On Linux, run `~/.local/share/plaindo-capture-helper/plaindo-capture-helper --uninstall`. Keep it if you also use Quick Capture in Firefox or Thunderbird.

Your emails, your `inbox.txt` and everything you saved stay as they are.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| **Open MailCraft first** | Close MailCraft completely and open it from the launcher. Launch options do not apply to a window that is already open. |
| **Select an email in MailCraft first** | Select an email in the Mail view. |
| **Select only one email in MailCraft** | Each press saves one email. |
| **The email is no longer in MailCraft** | The message was permanently deleted, or its folder is not in this MailCraft. |

## Technical details

- **What it reads:** the selected message's subject and Message-ID. To open an entry, it compares the Message-IDs of the messages in your folders. MailCraft's answers can include the message text, which the helper does not keep.
- **How it connects:** the [helper](../plaindo-capture-helper/README.md) starts for each request, reads the channel's key from MailCraft's settings folder and stops again. It uses only `127.0.0.1`.

## Build from source

Run `powershell -NoProfile -File ./package.ps1`. The [helper](../plaindo-capture-helper/README.md) is written in Rust and shared with Firefox and Thunderbird.

## License

[MIT](LICENSE). `THIRD-PARTY-LICENSES.txt` in each package lists the libraries of the helper.
