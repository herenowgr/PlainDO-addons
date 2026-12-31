// SPDX-License-Identifier: MIT
#![cfg_attr(windows, windows_subsystem = "windows")]
//! Native messaging host for PlainDo Quick Capture in Firefox and Thunderbird, and the MailCraft connection.

mod capture;
mod collection;
mod install;
mod mailcraft;
#[cfg(windows)]
mod windows_shell;

use serde_json::{Value, json};
use std::io::{self, Read, Write};
use std::path::PathBuf;

const MESSAGE_LIMIT: usize = 900_000;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Client {
    Firefox,
    Thunderbird,
    /// Has no add-ons. A shortcut starts the helper with `--mailcraft save`.
    MailCraft,
}

impl Client {
    /// The applications that start the helper through native messaging.
    pub const HOSTED: [Client; 2] = [Client::Firefox, Client::Thunderbird];

    pub fn name(self) -> &'static str {
        match self {
            Client::Firefox => "Firefox",
            Client::Thunderbird => "Thunderbird",
            Client::MailCraft => "MailCraft",
        }
    }

    pub fn host(self) -> &'static str {
        match self {
            Client::Firefox => "eu.plaindo.quick_capture",
            Client::Thunderbird => "eu.plaindo.thunderbird_capture",
            Client::MailCraft => "eu.plaindo.mailcraft_capture",
        }
    }

    pub fn add_on(self) -> &'static str {
        match self {
            Client::Firefox => "quick-capture@plaindo.eu",
            Client::Thunderbird => "thunderbird-capture@plaindo.eu",
            Client::MailCraft => "mailcraft-capture@plaindo.eu",
        }
    }
}

/// An error the add-on shows to the person, with a code it can act on.
#[derive(Debug)]
pub struct CaptureError {
    pub message: String,
    pub code: &'static str,
    pub note: Option<(String, String)>,
}

pub type Result<T> = std::result::Result<T, CaptureError>;

pub fn fail<T>(message: &str, code: &'static str) -> Result<T> {
    Err(CaptureError { message: message.into(), code, note: None })
}

impl From<io::Error> for CaptureError {
    fn from(error: io::Error) -> Self {
        let (message, code) = match error.kind() {
            io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => ("Could not write to the collection.", "permission"),
            _ => ("Could not complete the capture. Check the collection and try again.", "io"),
        };
        CaptureError { message: message.into(), code, note: None }
    }
}

fn read_request(input: &mut impl Read) -> Result<Value> {
    let mut header = [0; 4];
    input.read_exact(&mut header)?;
    let length = u32::from_ne_bytes(header) as usize;
    if length == 0 || length > MESSAGE_LIMIT {
        return fail("The capture is too large.", "input");
    }
    let mut payload = vec![0; length];
    if input.read_exact(&mut payload).is_err() {
        return fail("The capture was incomplete.", "input");
    }
    match serde_json::from_slice(&payload) {
        Ok(request) => Ok(request),
        Err(_) => fail("The capture request was not recognized.", "input"),
    }
}

/// The answer to one request, for an add-on or for PlainDo.
pub fn reply(result: Result<Value>) -> Value {
    match result {
        Ok(result) => json!({ "ok": true, "result": result }),
        Err(error) => {
            let mut response = json!({ "ok": false, "error": error.message, "code": error.code, "path": null });
            if let Some((path, id)) = error.note {
                response["path"] = json!(path);
                response["collectionId"] = json!(id);
            }
            response
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args_os().skip(1).map(|arg| arg.to_string_lossy().into_owned()).collect();
    if let [action] = args.as_slice() {
        match action.as_str() {
            "--install" => return install::run(true),
            "--uninstall" => return install::run(false),
            _ => {}
        }
    }
    if let Some((flag, operation)) = args.split_first()
        && flag == "--mailcraft"
    {
        return mailcraft::command(&operation.iter().map(String::as_str).collect::<Vec<_>>());
    }
    // The applications start the host with its manifest path and the add-on ID.
    // A command-line test names the client and supplies disposable settings instead. The wire protocol cannot.
    let test = match args.as_slice() {
        [flag, client, settings] if flag == "--test-settings" => {
            Client::HOSTED.into_iter().find(|known| known.name().eq_ignore_ascii_case(client)).map(|known| (known, PathBuf::from(settings)))
        }
        _ => None,
    };
    let caller = Client::HOSTED.into_iter().find(|known| args.iter().any(|arg| arg == known.add_on()));
    let Some((client, settings)) = test.or_else(|| caller.and_then(|known| Some((known, install::settings_file(known)?)))) else {
        // Started by a person, for example with a double click.
        return install::run(true);
    };

    let request = read_request(&mut io::stdin().lock());
    let result = request.and_then(|request| capture::run(client, &settings, &request));
    let body = reply(result).to_string();
    let mut output = io::stdout().lock();
    let sent = output
        .write_all(&(body.len() as u32).to_ne_bytes())
        .and_then(|()| output.write_all(body.as_bytes()))
        .and_then(|()| output.flush());
    if sent.is_err() {
        std::process::exit(1);
    }
}
