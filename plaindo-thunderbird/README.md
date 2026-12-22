# PlainDo Quick Capture for Thunderbird

**An email that needs action does not have to live in your mailbox.** One click puts its subject in your GTD.txt Inbox, with a reference that leads back to the original message:

```text
2026-12-21 Contract renewal — Open in Thunderbird (mid:abc123@example.org)
```

**You need:** Thunderbird 140 or later on Windows or Linux, and a folder with an `inbox.txt` file. The file can be empty. The PlainDo app is optional.

## Install

There are two parts: a small helper that writes to your `inbox.txt`, and the add-on.

1. Download `PlainDo-Thunderbird-Windows.zip` or `PlainDo-Thunderbird-Linux.tar.gz` from [Releases](https://github.com/herenowgr/PlainDO-addons/releases) and extract it. The same steps are in `INSTALL.txt` inside the package.
2. Install the helper once:
   - **Windows:** double-click `PlainDo-Capture-Helper.exe`. Windows may warn about an unknown publisher, because the helper is not signed.
   - **Linux:** open a terminal in the extracted folder and run `./plaindo-capture-helper --install`.
3. In Thunderbird, open **Add-ons and Themes**, select the gear, then **Install Add-on From File…**. Choose `PlainDo-Thunderbird.xpi`.

On Linux, Thunderbird from Snap or Flatpak may block the helper. If it does, use Thunderbird from your distribution's packages or from thunderbird.net.

## Save an email

1. Open a message and select **Save to PlainDo Inbox**.
2. The first time, select **Choose folder** and pick the folder with your `inbox.txt`. Then select **Save to PlainDo Inbox** again.

To use another folder later, open the add-on's options in Thunderbird.

In PlainDo for Windows, **Open in Thunderbird** under the entry opens the original message. The message must still be in Thunderbird.

## Uninstall

First remove the add-on: in Thunderbird, open **Add-ons and Themes** and remove **PlainDo Quick Capture for Thunderbird**.

Then remove the helper:

- **Windows:** open **Settings → Apps**, find **PlainDo Capture Helper** and select **Uninstall**.
- **Linux:** run `~/.local/share/plaindo-capture-helper/plaindo-capture-helper --uninstall` in a terminal.

Your emails, your `inbox.txt` and everything you saved stay as they are. Firefox uses the same helper, so keep it if you also use Quick Capture in Firefox.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| **Install the PlainDo helper** | Run the helper again as in step 2, then restart Thunderbird. |
| **Choose the folder containing your GTD.txt Inbox** | Pick the folder that has `inbox.txt` directly inside it. |
| **Open one message from your Thunderbird mailbox** | Open a single message from a mailbox, not an `.eml` file. |
| **The message has no supported Message-ID** | This email has no usable reference. Add it to your Inbox by hand. |

## Technical details

- **Extension:** Manifest V3 for Thunderbird 140 or later, with the permissions `messagesRead` and `nativeMessaging`.
- **What it reads:** the subject and the Message-ID of the message you save. It does not read the body or the attachments.
- **How it writes:** through the [native helper](../plaindo-capture-helper/README.md) `eu.plaindo.thunderbird_capture`, which starts for each request and then stops. Neither part uses the network.
- **The reference:** a `mid:` link with the Message-ID, percent-encoded. It has no account or folder name, so it works after you move the message to another folder.
- **Safe saves:** the Inbox is read again just before it is replaced. If another program changed it, the save stops and asks you to try again. An identical line from the same day is not added twice.

## Build from source

Run `powershell -NoProfile -File ./package-windows.ps1`. The [helper](../plaindo-capture-helper/README.md) is written in Rust and shared with Firefox.

## License

[MIT](LICENSE). `THIRD-PARTY-LICENSES.txt` in each package lists the libraries of the helper.
