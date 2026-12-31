# PlainDo Quick Capture for MailCraft

Use a keyboard shortcut to save the selected email's subject and a reference to the original message in your GTD.txt Inbox:

```text
2026-12-22 Contract renewal — Open in MailCraft (mid:abc123@example.org)
```

**You need:** MailCraft 0.18 or later and a folder with an `inbox.txt` file. The file can be empty. PlainDo for Windows adds the setup screen and **Open in MailCraft**.

> [!WARNING]
> **Other programs could read and move your email.** MailCraft has no add-ons, so this uses its control channel, which is off by default. While it is on, any program on your computer that reads the channel's key can read and move your email. MailCraft asks you before it sends or permanently deletes.

## Install

### Windows

1. Download `PlainDo-MailCraft-Windows.zip` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases), extract it and double-click `PlainDo-Capture-Helper.exe`. Windows may warn about an unknown publisher, because the helper is not signed.
2. Close MailCraft completely. In ArtCraft Launcher, open MailCraft's **Launch options…**, save `--control 7991 --control-agents-only`, and reopen it. To start MailCraft directly, use the same arguments on its executable.
3. In PlainDo, open **Settings → Add-ons**, select **Connect** next to MailCraft and then **Check connection**. With Helper 0.4.3 or later, **Finish setup** means the shortcut is registered but the Inbox folder is missing. Select **Choose folder** and pick the folder with `inbox.txt`. Use **Manage → Change folder** to switch later. Cancelling leaves the previous folder in place. For standalone setup, run the Capture Helper's `--mailcraft on` command below.

#### Start MailCraft directly

Replace `C:\path\to\MailCraft.exe` with the installed MailCraft desktop executable's full path. To reuse the command, put the Command Prompt line in the **Target** of a Windows shortcut.

PowerShell

```powershell
& 'C:\path\to\MailCraft.exe' --control 7991 --control-agents-only
```

Command Prompt or shortcut target

```cmd
"C:\path\to\MailCraft.exe" --control 7991 --control-agents-only
```

#### Enable capture without opening PlainDo

Run the command for your shell. This registers the **Ctrl+Alt+M** capture shortcut and checks the MailCraft channel. The response includes `open: true` when MailCraft answers. If it reports `open: false`, check the MailCraft start command and run `--mailcraft status` in place of `--mailcraft on` to check again.

PowerShell expands `$env:LOCALAPPDATA` and uses `&` to run a quoted executable path. Command Prompt expands `%LOCALAPPDATA%` and runs the quoted path directly.

```powershell
& "$env:LOCALAPPDATA\PlainDoCaptureHelper\plaindo-capture-helper.exe" --mailcraft on
```

```cmd
"%LOCALAPPDATA%\PlainDoCaptureHelper\plaindo-capture-helper.exe" --mailcraft on
```

### Linux (experimental)

1. Extract `PlainDo-MailCraft-Linux.tar.gz` and run `./plaindo-capture-helper --install` in that folder.
2. Start MailCraft with `--control 7991 --control-agents-only`.
3. In your desktop's keyboard settings, add a shortcut for this command:

   ```sh
   ~/.local/share/plaindo-capture-helper/plaindo-capture-helper --mailcraft save
   ```

## Save an email

1. Select one email in MailCraft and press **Ctrl+Alt+M**, or the shortcut you chose.
2. If you haven't chosen a folder yet, choose the folder with your `inbox.txt`.
3. **Saved to Inbox** confirms that the shortcut wrote the entry. Capturing the same email again on the same day shows **Already saved to Inbox today**.

In PlainDo for Windows, **Open in MailCraft** under the entry opens the message, also after you move it to another folder. MailCraft must be open.

## Uninstall

1. In PlainDo, open **Settings → Add-ons → MailCraft** and select **Disconnect**. For standalone setup, run the Capture Helper command above with `--mailcraft off` to remove its shortcut.
2. Close MailCraft and remove the control arguments from the launcher or shortcut you use to start it.
3. Remove the helper. On Windows, open **Settings → Apps**, find **PlainDo Capture Helper** and select **Uninstall**. On Linux, run `~/.local/share/plaindo-capture-helper/plaindo-capture-helper --uninstall`. Keep it if you also use Quick Capture in Firefox or Thunderbird.

Your emails, your `inbox.txt` and everything you saved stay as they are.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| **Open MailCraft first** | Close MailCraft completely and open it from the launcher. Launch options do not apply to a window that is already open. |
| **Select an email in MailCraft first** | Select an email in the Mail view. |
| **Select only one email in MailCraft** | Each press saves one email. |
| **The email was not found in time** | For older captures or a different computer, restore the original subject in the task and try again. A search through a large mailbox can time out after 20 seconds. |
| **The email is no longer in MailCraft** | The message was permanently deleted, or its folder is not in this MailCraft. |

## Privacy

The helper connects to MailCraft on your computer. It saves the selected message's subject and Message-ID. MailCraft may also return the message text, which the helper discards.

To find a message after you rename a task, the helper keeps the local MailCraft number and a SHA-256 hash of the Message-ID for the last 16,384 distinct captures. This index stays on this computer beside the helper settings. It contains no subject or message text. Before opening an email the helper checks the full Message-ID. Disconnecting MailCraft or uninstalling the helper clears the index.

## Build from source

Run `powershell -NoProfile -File ./package.ps1`. The [helper](../plaindo-capture-helper/README.md) is written in Rust and shared with Firefox and Thunderbird.

## License

[MIT](LICENSE). `THIRD-PARTY-LICENSES.txt` in each package lists the libraries of the helper.
