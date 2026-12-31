# PlainDo Quick Capture for Thunderbird

Save an email's subject and a reference to the original message in your GTD.txt Inbox:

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

Right-click a message in the message list or inside an open message and choose **Save to PlainDo Inbox**. To save several messages from the list, select them first and right-click one of the selected rows. Each message gets its own line. The **Save to PlainDo Inbox** button is also available on an open message.

The first time, select **Choose folder** and pick the folder with your `inbox.txt`. A right-click capture resumes after you choose the folder. If you used the toolbar button, return to the message and select **Save to PlainDo Inbox** again.

To use another folder later, open the add-on's options in Thunderbird.

If a message has a missing or unsupported Message-ID, Quick Capture skips it and continues with the remaining messages. The popup counts new saves, messages already in Inbox and skipped messages separately. Add skipped messages by hand. **Try again** retries an interrupted save without repeating successful or skipped messages.

With helper 0.4.3, notifications with a path such as `org/repo/actions/runs/42` as their Message-ID can also be saved. Use a version of PlainDo for Windows that supports these references to open them. Older versions display the reference as text.

In PlainDo for Windows, **Open in Thunderbird** under the entry opens the original message, even if you moved it to another folder in Thunderbird.

If another program changes your Inbox during a save, Quick Capture asks you to retry. It skips identical entries from the same day.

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

## Privacy

The add-on reads the subject and Message-ID of the email you save and passes them to the [helper](../plaindo-capture-helper/README.md) on your computer. The add-on and helper keep the email body and attachments in Thunderbird and send no information over the internet.

## Build from source

Run `powershell -NoProfile -File ./package-windows.ps1`. The [helper](../plaindo-capture-helper/README.md) is written in Rust and shared with Firefox.

## License

[MIT](LICENSE). `THIRD-PARTY-LICENSES.txt` in each package lists the libraries of the helper.
