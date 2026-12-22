# Telegram to your PlainDo Inbox

**Think of something on the go? Send it to yourself in Telegram.** Write a text or record a voice message in a chat that only you use, and PlainDo adds it to your Inbox.

```text
2026-12-21 Call the plumber about the boiler
2026-12-21 Voice note 22:59 (0:14) file:files/audio/2026-12-21-225904.ogg
```

You do this through your own Telegram **bot**: a Telegram account that a program uses instead of a person. Creating one is free, takes a few minutes and needs no programming.

**You need:** a Telegram account, and PlainDo for Android or Windows with your lists already open in it. In PlainDo, look for **Telegram** in **Settings → Add-ons**. If it is not there, install the latest [PlainDo release](https://github.com/herenowgr/PlainDo/releases). There is nothing to download from this page.

[Create the bot](#1-create-your-bot) · [Connect it](#2-connect-the-bot-to-plaindo) · [First message](#3-send-your-first-message) · [Good to know](#good-to-know) · [Problems](#if-something-goes-wrong) · [Disconnect](#disconnect)

## 1. Create your bot

You create bots by chatting with **BotFather**, Telegram's own bot for this job. Use the device that has PlainDo, because you will copy a long code into it. On a computer without the Telegram app, you can use [web.telegram.org](https://web.telegram.org).

1. Open [@BotFather](https://t.me/BotFather) in Telegram. Check that the username is exactly **@BotFather** and that it has the verified mark. Select **Start**.
2. Send this message:

   ```text
   /newbot
   ```

3. BotFather asks for a **name**. This is what you see at the top of the chat. Send any name, for example `My Inbox`.
4. BotFather asks for a **username**. It must be unique in Telegram and end in `bot`, for example `anna_inbox_2026_bot`. Use 5 to 32 Latin letters, numbers and underscores. If the username is taken, send another one.
5. BotFather replies with a **token**, a long code that looks like this made-up one:

   ```text
   123456789:AAExampleExampleExampleExampleExample
   ```

6. Copy the whole token, with the numbers and the colon at the start.

> [!IMPORTANT]
> **The token is the key to your bot.** Anyone who has it can read what you send to the bot. Paste it only in PlainDo, and do not send it to anyone.

## 2. Connect the bot to PlainDo

1. In PlainDo, open **Settings → Add-ons**.
   - **Android:** tap **Telegram**, then **Connect Telegram**.
   - **Windows:** select **Connect** next to Telegram.
2. Paste the token in **Bot token** and select **Continue**. PlainDo shows the name of the bot it found.
3. Select **Open bot in Telegram**. Your bot opens in Telegram.
4. Select **Start** in Telegram. This tells PlainDo which Telegram account is yours, so it ignores messages from anyone else.
5. Go back to PlainDo. After a few seconds, Telegram shows **Connected**.

## 3. Send your first message

1. In Telegram, open the chat with your bot and send a message, for example `Call the plumber`. The bot does not reply.
2. In PlainDo, open the Telegram page in **Settings → Add-ons** and select **Check now**.
3. Open **Inbox**. Your message is there, with the date you sent it.

From now on, PlainDo checks for new messages when you open it and while you use it. To find the bot quickly, pin its chat in Telegram.

## What you can send

| You send | You get in your Inbox |
| --- | --- |
| Text | One entry. Several lines become one line. |
| Text with `@phone`, `+project` or `(A)` at the start | The same entry with that context, project or priority |
| A link | The entry, with the link ready to open |
| A forwarded message | Plain text. Words in it never become tags. |
| A voice message | An entry with a player. The recording is saved in `files/audio` with your lists. |
| An audio file up to 20 MB | The same as a voice message |
| A photo, video or document | An entry that says it was not imported. The file stays in Telegram. |

## Good to know

- **Open PlainDo at least once a day.** Telegram keeps new messages for PlainDo for 24 hours. Older ones are not added to your Inbox, but they stay in your Telegram chat.
- **Telegram can read what you send to the bot.** Chats with bots are not end-to-end encrypted. Do not send passwords or other secrets.
- **Your token** is encrypted on your device and is never saved with your lists.
- **No PlainDo server.** PlainDo talks to Telegram directly.
- **More than one device:** if your lists are on WebDAV, paste the same token on each device. If your lists are in a folder on the device, connect Telegram on one device only, or an entry may appear twice.
- **One bot, one job.** Do not use a bot that another service already uses.
- **Later changes:** if you edit or delete a message in Telegram after PlainDo has added it, the entry stays as it is.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| **Telegram did not accept this token** | Copy the whole token from BotFather's message again, with the numbers and the colon. |
| **Another service already uses this bot** | Create a new bot for PlainDo with `/newbot`. |
| **Connect your collection in Storage first** | Open your lists in PlainDo, then connect Telegram. |
| **Waiting for you to tap Start…** does not go away | Open the bot with the **Open bot in Telegram** button, not from the search in Telegram, and select **Start**. The button carries a code that PlainDo waits for. |
| The bot opened in the browser instead of the app | Choose to open it in Telegram, or continue on [web.telegram.org](https://web.telegram.org). |
| **Telegram no longer accepts the saved token** | The token changed. Send `/token` to BotFather, choose your bot, and connect again with the token it shows. |
| **Messages sent before … may be missing** | PlainDo had not checked for more than 24 hours. Look in the chat for older messages and send them again. |
| Someone else saw your token | Send `/revoke` to BotFather and choose your bot. The old token stops working. Connect again with the new one. |

## Disconnect

In PlainDo, open the Telegram page in **Settings → Add-ons** and select **Disconnect**. This removes the token from that device. Your entries and recordings stay as they are.

If you no longer want the bot at all, send `/deletebot` to BotFather and choose it. This cannot be undone.

## Technical details

- **Where it runs:** the feature is part of the [PlainDo app](https://github.com/herenowgr/PlainDo). This folder has only the guide.
- **Connection:** requests go only to `https://api.telegram.org`, with the [Bot API](https://core.telegram.org/bots/api) methods `getMe`, `getWebhookInfo`, `getUpdates` and `getFile`. PlainDo never sends messages.
- **Several devices:** `.gtd/telegram.json` in your collection records which messages were already added, so that two devices on the same WebDAV server do not add them twice. It has the bot's number, your Telegram user number and message numbers, but no text and no token.

## License

[MIT](../LICENSE).
