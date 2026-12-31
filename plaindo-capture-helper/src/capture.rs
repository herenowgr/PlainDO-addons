// SPDX-License-Identifier: MIT
use crate::collection::{Collection, EDIT_CONFLICT, RESERVED, Stage, check_entry, lock, resolve_within_files, setup_error};
use crate::{CaptureError, Client, Result, fail};
use regex::{Captures, Regex};
use serde_json::{Value, json};
use std::fs;
use std::path::Path;
use std::sync::LazyLock;

fn pattern(text: &str) -> Regex {
    Regex::new(text).expect("the pattern is a constant")
}

static SPACE: LazyLock<Regex> = LazyLock::new(|| pattern(r"[\s\u{feff}]+"));
static ESCAPE_PATH: LazyLock<Regex> = LazyLock::new(|| pattern(r"[%\s\u{feff}]"));
static TOKEN: LazyLock<Regex> = LazyLock::new(|| pattern(r"\S+"));
static FIELD: LazyLock<Regex> = LazyLock::new(|| pattern(r"^[A-Za-z][A-Za-z0-9_-]*:.+"));
static WEB: LazyLock<Regex> = LazyLock::new(|| pattern(r"(?i)^https?://"));
static RECORD: LazyLock<Regex> = LazyLock::new(|| pattern(r"^[0-9]{4}-[0-9]{2}-[0-9]{2} [^\r\n]+$"));
static NOT_SLUG: LazyLock<Regex> = LazyLock::new(|| pattern(r"[^\p{L}\p{Nd}]+"));
static ESCAPED: LazyLock<Regex> = LazyLock::new(|| pattern(r"%[A-Fa-f0-9]{2}"));
static EXCERPT_LINE: LazyLock<Regex> = LazyLock::new(|| pattern(r"[^\r\n]*\S[^\r\n]*"));
static MESSAGE_ID: LazyLock<Regex> = LazyLock::new(|| {
    let atom = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+";
    pattern(&format!(r"\A({atom}(?:\.{atom})*)@({atom}(?:\.{atom})*|\[[\x21\x23-\x5a\x5e-\x7e]+\])\z"))
});

fn text<'a>(values: &'a Value, name: &str) -> &'a str {
    values[name].as_str().unwrap_or("")
}

fn one_line(value: &str) -> String {
    SPACE.replace_all(value, " ").replace(|c: char| c.is_ascii_control(), "").trim().into()
}

/// Quotes words that GTD.txt would read as a tag or a field.
fn literal_description(value: &str) -> String {
    let quoted = TOKEN.replace_all(value, |found: &Captures| {
        let token = &found[0];
        let tag = token.len() > 1 && token.starts_with(['@', '+']);
        let field = (token == "after:" || FIELD.is_match(token)) && !token.starts_with("h:") && !WEB.is_match(token);
        if tag || field { format!("“{token}”") } else { token.into() }
    });
    quoted.into()
}

fn source_url(value: &str) -> Result<String> {
    let plain = WEB.is_match(value) && !value.contains(|c: char| c.is_whitespace() || c.is_ascii_control());
    match url::Url::parse(value) {
        Ok(url) if plain && url.username().is_empty() && url.password().is_none() => Ok(url.into()),
        _ => fail("The source must be a valid HTTP or HTTPS URL.", "input"),
    }
}

fn today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

fn write_note(collection: &Collection, title: &str, url: &str, excerpt: &str) -> Result<String> {
    let mut lines = EXCERPT_LINE.find_iter(excerpt);
    let Some(first) = lines.next() else {
        return fail("Select some text to save as a note.", "input");
    };
    let excerpt = &excerpt[first.start()..lines.last().unwrap_or(first).end()];
    let folder = collection.note_folder()?;
    let words = NOT_SLUG.replace_all(&title.to_lowercase(), "-").trim_matches('-').chars().take(70).collect::<String>();
    let mut slug = words.trim_end_matches('-').to_owned();
    if slug.is_empty() || RESERVED.is_match(&slug) {
        slug.insert_str(0, "clip-");
    }
    let source = format!("# {title}\n\nSource: {url}\n\n{excerpt}\n");
    for index in 1..1000 {
        let name = if index == 1 { format!("{slug}.md") } else { format!("{slug}-{index}.md") };
        let path = folder.join(&name);
        let relative = format!("{}/{name}", collection.folder);
        if let Ok(entry) = fs::symlink_metadata(&path) {
            if !entry.is_dir() {
                check_entry(&path, false)?;
                if fs::read(&path)? == source.as_bytes() {
                    return Ok(relative);
                }
            }
            continue;
        }
        if Stage::write(&folder, ".plaindo-note-", &source)?.create(&path)? {
            return Ok(relative);
        }
    }
    fail("Too many notes share this title.", "conflict")
}

fn quick_save(collection: &Collection, capture: &Value) -> Result<Value> {
    let kind = text(capture, "kind");
    if kind == "bound-edit" && text(capture, "collectionId") != collection.identity()? {
        return fail(EDIT_CONFLICT, "conflict");
    }
    let _lock = collection.lock()?;
    let url = source_url(text(capture, "url"))?;
    let mut title = one_line(text(capture, "title"));
    if title.is_empty() {
        title.clone_from(&url);
    }
    if kind == "page" || kind == "edit" || kind == "bound-edit" {
        let collection_id = if kind == "page" && capture["bindCollection"] == true {
            Some(collection.identity()?)
        } else {
            None
        };
        if title == url {
            title = url::Url::parse(&url).ok().and_then(|url| url.host_str().map(String::from)).unwrap_or(title);
        }
        let previous = (kind != "page").then(|| text(capture, "record"));
        if previous.is_some_and(|record| !RECORD.is_match(record)) {
            return fail("The original Inbox entry is missing.", "input");
        }
        let date = previous.map_or_else(today, |record| record[..10].into());
        let note = one_line(text(capture, "text"));
        let mut record = format!("{date} {}", literal_description(&title));
        if !note.is_empty() {
            record += &format!(" — {}", literal_description(&note));
        }
        record += &format!(" url:{url}");
        let status = collection.update_inbox(&record, previous)?;
        let mut result = json!({ "status": status, "record": record });
        if let Some(id) = collection_id {
            result["collectionId"] = json!(id);
        }
        return Ok(result);
    }

    let collection_id = collection.identity()?;
    let path = match kind {
        "selection" => write_note(collection, &title, &url, text(capture, "selection"))?,
        "note-link" | "bound-note-link" => text(capture, "path").into(),
        _ => return fail("Unknown capture type.", "input"),
    };
    let target = resolve_within_files(&collection.root, &path, false)?;
    if kind != "selection" && text(capture, "collectionId") != collection_id {
        return fail("Choose the collection where the note was saved, then add its link again.", "conflict");
    }
    if !path.to_ascii_lowercase().ends_with(".md") {
        return fail("The saved note path is invalid.", "input");
    }
    for parent in target.ancestors().skip(1).take_while(|parent| *parent != collection.root) {
        check_entry(parent, true)?;
    }
    check_entry(&target, false)?;
    let link = ESCAPE_PATH.replace_all(&path, |found: &Captures| {
        found[0].bytes().map(|byte| format!("%{byte:02X}")).collect::<String>()
    });
    let record = format!("{} Review note “{}” file:{link}", today(), literal_description(&title));
    match collection.update_inbox(&record, None) {
        Ok(status) => Ok(json!({ "status": status, "record": record, "path": path })),
        Err(error) if error.code == "recovery" => Err(CaptureError { note: Some((path, collection_id)), ..error }),
        Err(_) => Err(CaptureError {
            message: "The note was saved. Add its link to the Inbox to finish.".into(),
            code: "partial",
            note: Some((path, collection_id)),
        }),
    }
}

fn encode_message_id(client: Client, value: &str) -> Result<String> {
    let value = value.strip_prefix('<').and_then(|inner| inner.strip_suffix('>')).unwrap_or(value);
    // Recent Thunderbird builds decode a raw mid: argument, while ESR looks it up literally.
    let supported = value.len() <= 996 && !ESCAPED.is_match(value);
    // Thunderbird also indexes path IDs from notification mail, without an @.
    if client == Client::Thunderbird && supported && value.contains('/') && value.split('/').all(|part| {
        !part.is_empty() && !part.starts_with('.') && part.bytes().all(|b| b.is_ascii_alphanumeric() || b"._~-".contains(&b))
    }) {
        return Ok(value.replace('/', "%2F"));
    }
    let Some(parts) = MESSAGE_ID.captures(value).filter(|_| supported) else {
        return fail("The message has no supported Message-ID.", "input");
    };
    let encode = |part: &str| {
        let bytes = part.bytes().map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'.' | b'_' | b'~' | b'-' => char::from(byte).to_string(),
            _ => format!("%{byte:02X}"),
        });
        bytes.collect::<String>()
    };
    Ok(format!("{}@{}", encode(&parts[1]), encode(&parts[2])))
}

/// Saves the subject of an email with a reference to the message.
pub fn save_message(client: Client, collection: &Collection, capture: &Value) -> Result<Value> {
    let _lock = collection.lock()?;
    let message_id = encode_message_id(client, text(capture, "messageId"))?;
    let mut subject = one_line(text(capture, "subject"));
    if subject.is_empty() {
        subject = "(No subject)".into();
    }
    let record = format!("{} {} — Open in {} (mid:{message_id})", today(), literal_description(&subject), client.name());
    let status = collection.update_inbox(&record, None)?;
    Ok(json!({ "status": status, "record": record }))
}

pub fn run(client: Client, settings: &Path, request: &Value) -> Result<Value> {
    let _lock = lock(settings)?;
    let operation = text(request, "op");
    if operation == "connectCollection" {
        return Collection::connect(settings);
    }
    let collection = Collection::load(settings)?;
    if operation == "getCollection" {
        return Ok(collection.map_or(Value::Null, |collection| collection.description()));
    }
    let capture = &request["capture"];
    if collection.is_none() && client == Client::Firefox && operation == "quickSave" && text(capture, "kind") == "bound-edit" {
        return fail(EDIT_CONFLICT, "conflict");
    }
    let collection = collection.ok_or_else(setup_error)?;
    match (client, operation) {
        (Client::Thunderbird, "saveThunderbird") if capture.is_object() => save_message(client, &collection, capture),
        (Client::Firefox, "chooseNoteFolder") => collection.choose_folder(settings),
        (Client::Firefox, "quickSave") if capture.is_object() => quick_save(&collection, capture),
        _ => fail("The capture request was not recognized.", "input"),
    }
}
