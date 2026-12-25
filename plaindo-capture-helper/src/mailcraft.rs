// SPDX-License-Identifier: MIT
//! Saves the selected MailCraft email and opens it again, through MailCraft's local control channel.
//! The channel is off unless the person starts MailCraft with `--control`. Its protocol is documented at
//! <https://github.com/UCSLabs/mailcraft/blob/v0.18.0/docs/control-protocol.md>.

use crate::collection::{Collection, lock, setup_error};
use crate::{CaptureError, Client, Result, capture, fail, install};
use hmac::{Hmac, KeyInit, Mac};
use serde_json::{Value, json};
use sha2::Sha256;
use std::collections::HashSet;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::path::PathBuf;
use std::time::{Duration, Instant};

const KEY_FILE: &str = "control-key.local-";
const ANSWER_LIMIT: u64 = 64 << 20;
const SEARCH_TIME: Duration = Duration::from_secs(20);

/// Where MailCraft keeps the key of its channel. A Flatpak has its own settings folder.
fn key_folders() -> Vec<PathBuf> {
    #[cfg(windows)]
    let folders = [install::folder("APPDATA").map(|data| data.join("MailCraft"))];
    #[cfg(target_os = "macos")]
    let folders = [install::folder("HOME").map(|home| home.join("Library/Application Support/MailCraft"))];
    #[cfg(not(any(windows, target_os = "macos")))]
    let folders = {
        let home = install::folder("HOME");
        let config = install::folder("XDG_CONFIG_HOME").or_else(|| Some(home.as_ref()?.join(".config")));
        [
            config.map(|config| config.join("mailcraft")),
            home.map(|home| home.join(".var/app/io.github.billsecond.mailcraft/config/mailcraft")),
        ]
    };
    folders.into_iter().flatten().collect()
}

/// The port and key of every channel that left a key file, also one that is no longer open.
fn keys() -> Vec<(u16, String)> {
    let files = key_folders().into_iter().filter_map(|folder| fs::read_dir(folder).ok()).flatten().flatten();
    let key = |file: fs::DirEntry| {
        let port = file.file_name().to_str()?.strip_prefix(KEY_FILE)?.parse().ok()?;
        let key = fs::read_to_string(file.path()).ok()?.trim().to_owned();
        (key.len() >= 32 && key.bytes().all(|byte| byte.is_ascii_hexdigit())).then_some((port, key))
    };
    files.filter_map(key).collect()
}

fn unreachable_error() -> CaptureError {
    CaptureError {
        message: "Open MailCraft first. If it is already open, close it completely and open it again from ArtCraft Launcher.".into(),
        code: "closed",
        path: None,
    }
}

fn no_answer<E>(_: E) -> CaptureError {
    CaptureError { message: "MailCraft did not answer. Try again.".into(), code: "mailcraft", path: None }
}

fn from_hex(text: &str) -> Option<Vec<u8>> {
    let digits = text.bytes().map(|byte| char::from(byte).to_digit(16)).collect::<Option<Vec<_>>>()?;
    let (pairs, rest) = digits.as_chunks::<2>();
    rest.is_empty().then(|| pairs.iter().map(|[high, low]| (high * 16 + low) as u8).collect())
}

struct Channel {
    stream: BufReader<TcpStream>,
    key: String,
}

impl Channel {
    /// Connects to the first MailCraft that proves it wrote the key, before the key is sent to it.
    fn open() -> Result<Channel> {
        for (port, key) in keys() {
            let address = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
            let Ok(stream) = TcpStream::connect_timeout(&address, Duration::from_secs(2)) else { continue };
            let limit = Some(Duration::from_secs(15));
            if stream.set_read_timeout(limit).and_then(|()| stream.set_write_timeout(limit)).is_err() {
                continue;
            }
            let mut channel = Channel { stream: BufReader::new(stream), key };
            if channel.is_mailcraft() == Some(true) {
                return Ok(channel);
            }
        }
        Err(unreachable_error())
    }

    fn is_mailcraft(&mut self) -> Option<bool> {
        let mut random = [0u8; 32];
        getrandom::fill(&mut random).ok()?;
        let nonce = random.iter().map(|byte| format!("{byte:02x}")).collect::<String>();
        let answer = self.exchange(&json!({ "id": 0, "method": "auth.challenge", "params": { "nonce": nonce } })).ok()?;
        let proof = from_hex(answer["result"]["proof"].as_str()?)?;
        let mut expected = Hmac::<Sha256>::new_from_slice(self.key.as_bytes()).ok()?;
        expected.update(format!("mailcraft-control-v1 {nonce}").as_bytes());
        Some(expected.verify_slice(&proof).is_ok())
    }

    fn exchange(&mut self, request: &Value) -> Result<Value> {
        self.stream.get_mut().write_all(format!("{request}\n").as_bytes()).map_err(no_answer)?;
        let mut line = Vec::new();
        self.stream.by_ref().take(ANSWER_LIMIT).read_until(b'\n', &mut line).map_err(no_answer)?;
        serde_json::from_slice(&line).map_err(no_answer)
    }

    /// Every request is marked as an agent's with nothing allowed, so MailCraft asks the person before anything risky.
    fn call(&mut self, method: &str, params: Value) -> Result<Value> {
        let request = json!({ "id": 1, "key": self.key, "agent": { "allow": [] }, "method": method, "params": params });
        let mut answer = self.exchange(&request)?;
        if answer["ok"] == true {
            return Ok(answer["result"].take());
        }
        if answer["error"].as_str().is_some_and(|error| error.contains("still opening")) {
            return fail("MailCraft is still opening. Try again in a moment.", "mailcraft");
        }
        Err(no_answer(()))
    }

    fn run(&mut self, command: &str, params: Value) -> Result<Value> {
        self.call("engine.execute", json!({ "command": command, "params": params }))
    }

    fn selected(&mut self) -> Result<Value> {
        let window = self.call("ui.inspect", json!({}))?;
        let messages = window["selection"]["messages"].as_array().map_or(&[][..], Vec::as_slice);
        let in_mail = window["view"]["module"].as_str().is_none_or(|module| module.eq_ignore_ascii_case("mail"));
        match messages {
            [id] if in_mail => self.run("mail.get", json!({ "id": id })),
            [_, _, ..] if in_mail => fail("Select only one email in MailCraft.", "input"),
            _ => fail("Select an email in MailCraft first.", "input"),
        }
    }

    /// Every folder of every account, with Junk and Deleted Items last.
    fn folders(&mut self) -> Result<Vec<Value>> {
        fn collect(folders: &Value, found: &mut Vec<(bool, Value)>) {
            for folder in folders.as_array().into_iter().flatten() {
                found.push((matches!(folder["kind"].as_str(), Some("deleted" | "junk")), folder["id"].clone()));
                collect(&folder["folders"], found);
            }
        }
        let list = self.run("folder.list", json!({}))?;
        let mut found = Vec::new();
        for account in list["accounts"].as_array().into_iter().flatten() {
            collect(&account["folders"], &mut found);
        }
        found.sort_by_key(|(last, _)| *last);
        Ok(found.into_iter().map(|(_, id)| id).collect())
    }

    /// MailCraft cannot search by Message-ID. The subject narrows the search, and then every email is compared,
    /// because the person may have changed the entry in the Inbox.
    fn find(&mut self, message_id: &str, title: &str) -> Result<u64> {
        let folders = self.folders()?;
        let started = Instant::now();
        let words = title.replace(['"', '\\', '“', '”'], " ");
        let subject = words.chars().any(char::is_alphanumeric).then(|| format!("subject:\"{}\"", words.trim()));
        let mut seen = HashSet::new();
        for query in subject.into_iter().chain([String::new()]) {
            for folder in &folders {
                let list = self.run("mail.list", json!({ "folder": folder, "query": query, "limit": 10_000 }))?;
                for row in list["messages"].as_array().into_iter().flatten() {
                    // A closed conversation or group is one row that names its messages.
                    let grouped = ["conversation", "collapsed"].into_iter().filter_map(|name| row[name].as_array()).flatten();
                    for id in std::iter::once(&row["id"]).chain(grouped).filter_map(Value::as_u64) {
                        if !seen.insert(id) {
                            continue;
                        }
                        if started.elapsed() > SEARCH_TIME {
                            return fail("The email was not found in time. Search for its subject in MailCraft.", "missing");
                        }
                        let message = self.run("mail.get", json!({ "id": id }))?;
                        if message["messageId"].as_str().is_some_and(|found| bare(found) == message_id) {
                            return Ok(id);
                        }
                    }
                }
            }
        }
        fail("The email is no longer in MailCraft.", "missing")
    }
}

fn bare(message_id: &str) -> &str {
    message_id.strip_prefix('<').and_then(|inner| inner.strip_suffix('>')).unwrap_or(message_id)
}

/// Returns null when the person closes the folder dialog.
fn save() -> Result<Value> {
    let message = Channel::open()?.selected()?;
    let settings = install::settings_file(Client::MailCraft).ok_or_else(setup_error)?;
    let _lock = lock(&settings)?;
    if Collection::load(&settings)?.is_none() && Collection::connect(&settings)?.is_null() {
        return Ok(Value::Null);
    }
    let collection = Collection::load(&settings)?.ok_or_else(setup_error)?;
    capture::save_message(Client::MailCraft, &collection, &message)
}

fn open(message_id: &str, title: &str) -> Result<Value> {
    let mut channel = Channel::open()?;
    let id = channel.find(bare(message_id), title)?;
    channel.run("mail.select", json!({ "id": id, "elsewhere": true }))?;
    #[cfg(windows)]
    crate::windows_shell::let_others_come_forward();
    channel.call("ui.focus", json!({}))?;
    Ok(json!({ "status": "opened" }))
}

/// `shortcut` is null until the person connects MailCraft. `open` tells whether MailCraft answers now.
fn status() -> Result<Value> {
    let open = Channel::open().and_then(|mut channel| channel.call("app.status", json!({}))).is_ok();
    Ok(json!({ "open": open, "shortcut": install::mailcraft_shortcut() }))
}

/// Runs `--mailcraft <operation>` and prints one JSON answer, in the same form as native messaging.
pub fn command(args: &[&str]) {
    let result = match args {
        ["save"] => save(),
        ["open", message_id] => open(message_id, ""),
        ["open", message_id, title] => open(message_id, title),
        ["status"] => status(),
        ["on"] => install::connect_mailcraft("Ctrl+Alt+M").and_then(|()| status()),
        ["on", keys] => install::connect_mailcraft(keys).and_then(|()| status()),
        ["off"] => install::disconnect_mailcraft().and_then(|()| status()),
        _ => fail("The capture request was not recognized.", "input"),
    };
    // A shortcut starts `save` without a window, so the person needs to see what happened.
    let show = args == ["save"] && std::env::var_os("PLAINDO_HELPER_QUIET").is_none();
    let shown = match &result {
        Ok(saved) if saved["status"] == "duplicate" => Some(Ok("Already saved to Inbox today.")),
        Ok(saved) if saved["status"] == "saved" => Some(Ok("Saved to Inbox")),
        Ok(_) => None,
        Err(error) => Some(Err(error.message.clone())),
    };
    println!("{}", crate::reply(result));
    match shown.filter(|_| show) {
        Some(Ok(text)) => notify(text),
        Some(Err(text)) => {
            rfd::MessageDialog::new().set_title("PlainDo Quick Capture").set_description(text).show();
        }
        None => {}
    }
}

#[cfg(windows)]
fn notify(text: &str) {
    crate::windows_shell::notify(text);
}

#[cfg(not(windows))]
fn notify(text: &str) {
    // The notification is a courtesy. The entry is already saved.
    let _ = std::process::Command::new("notify-send").args(["PlainDo", text]).status();
}
