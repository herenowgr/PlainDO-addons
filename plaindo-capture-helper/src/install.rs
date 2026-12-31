// SPDX-License-Identifier: MIT
//! Registers the helper for the current user, without administrator rights.

use crate::{Client, Result, fail};
use serde_json::json;
use std::path::{Path, PathBuf};
use std::{env, fs, io};

const EXECUTABLE: &str = if cfg!(windows) { "plaindo-capture-helper.exe" } else { "plaindo-capture-helper" };

pub fn folder(variable: &str) -> Option<PathBuf> {
    env::var_os(variable).map(PathBuf::from).filter(|path| path.is_absolute())
}

/// The folder for the helper itself.
pub fn program_folder() -> Option<PathBuf> {
    #[cfg(windows)]
    return Some(folder("LOCALAPPDATA")?.join("PlainDoCaptureHelper"));
    #[cfg(target_os = "macos")]
    return Some(folder("HOME")?.join("Library/Application Support/PlainDoCaptureHelper"));
    #[cfg(not(any(windows, target_os = "macos")))]
    Some(folder("XDG_DATA_HOME").or_else(|| Some(folder("HOME")?.join(".local/share")))?.join("plaindo-capture-helper"))
}

/// The collection each add-on writes to. On Windows this is the file that the earlier helpers used.
pub fn settings_file(client: Client) -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let name = match client {
            Client::Firefox => "PlainDoQuickCapture",
            Client::Thunderbird => "PlainDoThunderbirdCapture",
            Client::MailCraft => "PlainDoMailCraftCapture",
        };
        Some(folder("LOCALAPPDATA")?.join(name).join("collection.json"))
    }
    #[cfg(target_os = "macos")]
    return Some(program_folder()?.join(format!("{}.json", client.host())));
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let config = folder("XDG_CONFIG_HOME").or_else(|| Some(folder("HOME")?.join(".config")))?;
        Some(config.join("plaindo-capture-helper").join(format!("{}.json", client.host())))
    }
}

/// The folders where Firefox and Thunderbird look for the manifest. Windows uses the registry instead.
#[cfg(not(windows))]
fn manifest_folders() -> Option<Vec<PathBuf>> {
    let home = folder("HOME")?;
    #[cfg(target_os = "macos")]
    return Some(vec![
        home.join("Library/Application Support/Mozilla/NativeMessagingHosts"),
        home.join("Library/Mozilla/NativeMessagingHosts"),
    ]);
    #[cfg(not(target_os = "macos"))]
    Some(vec![home.join(".mozilla/native-messaging-hosts")])
}

#[cfg(windows)]
fn registry_key(client: Client) -> String {
    format!(r"Software\Mozilla\NativeMessagingHosts\{}", client.host())
}

/// The entry in **Settings → Apps**, where people look for a program to remove.
#[cfg(windows)]
const APPS_ENTRY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\PlainDoCaptureHelper";

/// Files of the separate Firefox and Thunderbird helpers that this one replaces.
#[cfg(windows)]
fn remove_earlier_helpers() -> io::Result<()> {
    let earlier = [(Client::Firefox, "PlainDoQuickCapture.exe", "firefox"), (Client::Thunderbird, "PlainDoThunderbirdCapture.exe", "thunderbird")];
    for (client, executable, name) in earlier {
        if let Some(folder) = settings_file(client).as_deref().and_then(Path::parent) {
            unless_absent(fs::remove_file(folder.join(executable)))?;
            unless_absent(fs::remove_file(folder.join(format!("{name}-native-host.json"))))?;
        }
    }
    Ok(())
}

/// Windows cannot remove a program while it runs, so a hidden command removes it a moment later.
#[cfg(windows)]
fn remove_after_exit(program: &Path) -> io::Result<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let command = format!(r#"/D /C "ping -n 4 127.0.0.1 >nul & del /F /Q "%PLAINDO_HELPER_FOLDER%\{EXECUTABLE}" & rmdir "%PLAINDO_HELPER_FOLDER%""#);
    std::process::Command::new("cmd.exe")
        .raw_arg(command + "\"")
        .env("PLAINDO_HELPER_FOLDER", program)
        .current_dir(env::temp_dir())
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map(drop)
}

/// The Start menu is one of the two places where Windows listens for the keys of a shortcut.
#[cfg(windows)]
fn shortcut_file() -> Option<PathBuf> {
    Some(folder("APPDATA")?.join(r"Microsoft\Windows\Start Menu\Programs\Save MailCraft email to PlainDo.lnk"))
}

/// The keys that save an email, or nothing while MailCraft is not connected.
pub fn mailcraft_shortcut() -> Option<String> {
    #[cfg(windows)]
    return crate::windows_shell::shortcut_keys(&shortcut_file()?);
    #[cfg(not(windows))]
    None
}

/// Adds the shortcut, or changes its keys.
#[cfg(windows)]
pub fn connect_mailcraft(keys: &str) -> Result<()> {
    let Some(keys) = crate::windows_shell::parse_keys(keys) else {
        return fail("Use Ctrl, Alt and one letter or number.", "input");
    };
    let program = program_folder().map(|folder| folder.join(EXECUTABLE)).filter(|program| program.is_file());
    let (Some(program), Some(file)) = (program, shortcut_file()) else {
        return fail("Install the PlainDo Capture Helper first.", "setup");
    };
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent)?;
    }
    let about = "Saves the email selected in MailCraft to your GTD.txt Inbox";
    crate::windows_shell::write_shortcut(&file, &program, "--mailcraft save", about, keys)
        .map_err(|error| io::Error::other(error).into())
}

/// Every desktop has its own shortcut settings, so the person adds the command there.
#[cfg(not(windows))]
pub fn connect_mailcraft(_: &str) -> Result<()> {
    fail("Add a shortcut for “plaindo-capture-helper --mailcraft save” in your keyboard settings.", "input")
}

/// Removes the shortcut and the chosen collection, so a new connection asks for the folder again.
pub fn disconnect_mailcraft() -> Result<()> {
    #[cfg(windows)]
    if let Some(file) = shortcut_file() {
        unless_absent(fs::remove_file(file))?;
    }
    if let Some(settings) = settings_file(Client::MailCraft) {
        unless_absent(fs::remove_file(settings.with_extension("messages.json")))?;
        unless_absent(fs::remove_file(settings))?;
    }
    Ok(())
}

fn no_home() -> io::Error {
    io::Error::new(io::ErrorKind::NotFound, "the user folder is unknown")
}

fn manifest(client: Client, executable: &Path) -> io::Result<String> {
    let Some(path) = executable.to_str() else {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "the user folder is not readable text"));
    };
    let manifest = json!({
        "name": client.host(),
        "description": format!("PlainDo Quick Capture for {}", client.name()),
        "path": path,
        "type": "stdio",
        "allowed_extensions": [client.add_on()],
    });
    Ok(manifest.to_string())
}

fn is_current(executable: &Path) -> io::Result<bool> {
    let current = fs::canonicalize(env::current_exe()?)?;
    Ok(fs::canonicalize(executable).is_ok_and(|installed| installed == current))
}

fn install() -> io::Result<()> {
    let program = program_folder().ok_or_else(no_home)?;
    fs::create_dir_all(&program)?;
    let executable = program.join(EXECUTABLE);
    if !is_current(&executable)? {
        // A new file replaces the old one, so a helper that is still running is not overwritten in place.
        let stage = program.join(format!("{EXECUTABLE}.new"));
        fs::copy(env::current_exe()?, &stage)?;
        #[cfg(unix)]
        fs::set_permissions(&stage, std::os::unix::fs::PermissionsExt::from_mode(0o755))?;
        fs::rename(&stage, &executable)?;
    }
    for client in Client::HOSTED {
        let text = manifest(client, &executable)?;
        let name = format!("{}.json", client.host());
        #[cfg(windows)]
        {
            let file = program.join(name);
            fs::write(&file, text)?;
            let user = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
            user.create_subkey(registry_key(client))?.0.set_value("", &file.as_os_str())?;
        }
        #[cfg(not(windows))]
        for folder in manifest_folders().ok_or_else(no_home)? {
            fs::create_dir_all(&folder)?;
            fs::write(folder.join(&name), &text)?;
        }
    }
    #[cfg(windows)]
    {
        let user = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
        let entry = user.create_subkey(APPS_ENTRY)?.0;
        entry.set_value("DisplayName", &"PlainDo Capture Helper")?;
        entry.set_value("DisplayVersion", &env!("CARGO_PKG_VERSION"))?;
        entry.set_value("Publisher", &"PlainDo")?;
        entry.set_value("DisplayIcon", &executable.as_os_str())?;
        entry.set_value("UninstallString", &format!("\"{}\" --uninstall", executable.display()))?;
        entry.set_value("NoModify", &1u32)?;
        entry.set_value("NoRepair", &1u32)?;
        // An earlier helper that is still in use is removed by the next installation.
        let _ = remove_earlier_helpers();
    }
    Ok(())
}

fn unless_absent(result: io::Result<()>) -> io::Result<()> {
    match result {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

fn remove_idle_collection_locks(program: &Path) -> io::Result<()> {
    if crate::collection::check_entry(program, true).is_err() {
        return Ok(());
    }
    let lock_name = regex::Regex::new(r"^collection-[0-9a-f]{64}\.lock$").unwrap();
    for entry in fs::read_dir(program)? {
        let entry = entry?;
        let path = entry.path();
        if !lock_name.is_match(&entry.file_name().to_string_lossy()) || crate::collection::check_entry(&path, false).is_err() {
            continue;
        }
        let Ok(file) = fs::OpenOptions::new().write(true).open(&path) else { continue };
        if file.try_lock().is_ok() && file.metadata()?.len() == 0 {
            unless_absent(fs::remove_file(path))?;
        }
    }
    Ok(())
}

/// Removes everything the helper added. The collections and everything already captured stay.
fn uninstall() -> io::Result<()> {
    let program = program_folder().ok_or_else(no_home)?;
    for client in Client::HOSTED {
        let name = format!("{}.json", client.host());
        #[cfg(windows)]
        {
            let user = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
            unless_absent(user.delete_subkey(registry_key(client)))?;
            unless_absent(fs::remove_file(program.join(name)))?;
        }
        #[cfg(not(windows))]
        for folder in manifest_folders().ok_or_else(no_home)? {
            unless_absent(fs::remove_file(folder.join(&name)))?;
        }
    }
    #[cfg(windows)]
    unless_absent(fs::remove_file(shortcut_file().ok_or_else(no_home)?))?;
    for client in Client::HOSTED.into_iter().chain([Client::MailCraft]) {
        if let Some(settings) = settings_file(client) {
            if client == Client::MailCraft {
                unless_absent(fs::remove_file(settings.with_extension("messages.json")))?;
            }
            unless_absent(fs::remove_file(settings.with_extension("lock")))?;
            unless_absent(fs::remove_file(&settings))?;
            // The folder stays if it holds anything else.
            let _ = settings.parent().map(fs::remove_dir);
        }
    }
    remove_idle_collection_locks(&program)?;
    let executable = program.join(EXECUTABLE);
    #[cfg(windows)]
    {
        let user = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
        unless_absent(remove_earlier_helpers())?;
        unless_absent(user.delete_subkey(APPS_ENTRY))?;
        if is_current(&executable)? {
            return remove_after_exit(&program);
        }
    }
    unless_absent(fs::remove_file(executable))?;
    let _ = fs::remove_dir(program);
    Ok(())
}

pub fn run(add: bool) {
    let result = if add { install() } else { uninstall() };
    let message = match (&result, add) {
        (Ok(()), true) => "The PlainDo helper is ready. Continue in Firefox, Thunderbird or PlainDo.",
        (Ok(()), false) => "The PlainDo helper was removed. Your GTD.txt files were not changed.",
        (Err(_), true) => "Could not install the PlainDo helper. Close Firefox and Thunderbird, then try again.",
        (Err(_), false) => "Could not remove the PlainDo helper. Close Firefox and Thunderbird, then try again.",
    };
    match &result {
        Ok(()) => println!("{message}"),
        Err(error) => eprintln!("{message} ({error})"),
    }
    // Windows starts the helper without a console. A script can turn the message off.
    #[cfg(windows)]
    if env::var_os("PLAINDO_HELPER_QUIET").is_none() {
        rfd::MessageDialog::new().set_title("PlainDo Quick Capture").set_description(message).show();
    }
    if result.is_err() {
        std::process::exit(1);
    }
}
