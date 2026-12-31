// SPDX-License-Identifier: MIT
use crate::{CaptureError, Result, fail, install};
use regex::Regex;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub static RESERVED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)").unwrap());
pub const EDIT_CONFLICT: &str = "The original Inbox entry changed. Reopen it in PlainDo to edit.";
static LINE_ENDING: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\r\n|\n|\r").unwrap());

pub struct Collection {
    pub root: PathBuf,
    pub folder: String,
}

pub fn setup_error() -> CaptureError {
    CaptureError { message: "Choose the folder containing your GTD.txt inbox.txt.".into(), code: "setup", note: None }
}

fn is_link(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const REPARSE_POINT: u32 = 0x400;
        metadata.file_attributes() & REPARSE_POINT != 0
    }
    #[cfg(not(windows))]
    metadata.file_type().is_symlink()
}

pub fn check_entry(path: &Path, directory: bool) -> Result<()> {
    let metadata = fs::symlink_metadata(path)?;
    let expected = if directory { metadata.is_dir() } else { metadata.is_file() };
    if is_link(&metadata) || !expected {
        return fail("The collection must use regular folders and files.", "permission");
    }
    Ok(())
}

/// Resolves links above the collection once, when the person chooses it. Afterwards every part must be a regular folder.
fn chosen_path(path: &Path) -> io::Result<PathBuf> {
    #[cfg(windows)]
    return std::path::absolute(path);
    #[cfg(not(windows))]
    fs::canonicalize(path)
}

/// Returns false when the folder has no Inbox, so the person can choose again.
fn check_root(root: &Path) -> Result<bool> {
    if !root.is_absolute() || !root.join("inbox.txt").try_exists()? {
        return Ok(false);
    }
    for directory in root.ancestors() {
        check_entry(directory, true)?;
    }
    check_entry(&root.join("inbox.txt"), false)?;
    Ok(true)
}

impl Collection {
    pub fn identity(&self) -> Result<String> {
        let root = fs::canonicalize(&self.root)?;
        let digest = Sha256::digest(root.as_os_str().as_encoded_bytes());
        Ok(digest.iter().map(|byte| format!("{byte:02x}")).collect())
    }

    pub fn lock(&self) -> Result<File> {
        let folder = install::program_folder().ok_or_else(setup_error)?;
        let key = self.identity()?;
        lock_file(&folder.join(format!("collection-{key}.lock")))
    }

    fn inbox(&self) -> PathBuf {
        self.root.join("inbox.txt")
    }

    pub fn description(&self) -> Value {
        let name = self.root.file_name().unwrap_or(self.root.as_os_str()).to_string_lossy();
        json!({ "name": name, "folder": self.folder })
    }

    pub fn load(settings: &Path) -> Result<Option<Collection>> {
        let text = match fs::read_to_string(settings) {
            Ok(text) => text,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error.into()),
        };
        let Ok(data) = serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')) else { return Ok(None) };
        let (Some(root), Some(folder)) = (data["root"].as_str(), data["folder"].as_str()) else { return Ok(None) };
        let root = PathBuf::from(root);
        if !check_root(&root)? {
            return Ok(None);
        }
        resolve_within_files(&root, folder, true)?;
        Ok(Some(Collection { root, folder: folder.into() }))
    }

    fn save(&self, settings: &Path) -> Result<()> {
        if let Some(parent) = settings.parent() {
            fs::create_dir_all(parent)?;
        }
        let Some(root) = self.root.to_str() else {
            return fail("Choose a folder whose path is readable text.", "permission");
        };
        Ok(fs::write(settings, json!({ "root": root, "folder": self.folder }).to_string())?)
    }

    pub fn connect(settings: &Path) -> Result<Value> {
        let dialog = rfd::FileDialog::new().set_title("Choose the GTD.txt collection that contains inbox.txt");
        let Some(selected) = dialog.pick_folder() else { return Ok(Value::Null) };
        let root = chosen_path(&selected)?;
        if !check_root(&root)? {
            return Err(setup_error());
        }
        let collection = Collection { root, folder: "files/clips".into() };
        read_text(&collection.inbox())?;
        collection.save(settings)?;
        Ok(collection.description())
    }

    pub fn choose_folder(mut self, settings: &Path) -> Result<Value> {
        let root = self.root.join("files");
        fs::create_dir_all(&root)?;
        check_entry(&root, true)?;
        let dialog = rfd::FileDialog::new().set_title("Choose a note folder inside this collection’s files folder").set_directory(&root);
        let Some(selected) = dialog.pick_folder() else { return Ok(Value::Null) };
        let selected = chosen_path(&selected)?;
        let Some(folder) = selected.strip_prefix(&root).ok().and_then(Path::to_str) else {
            return fail("Choose a folder inside this collection’s files folder.", "permission");
        };
        self.folder = format!("files/{}", folder.replace(std::path::MAIN_SEPARATOR, "/")).trim_end_matches('/').into();
        self.note_folder()?;
        self.save(settings)?;
        Ok(self.description())
    }

    pub fn note_folder(&self) -> Result<PathBuf> {
        let destination = resolve_within_files(&self.root, &self.folder, true)?;
        let mut current = self.root.clone();
        for part in self.folder.split('/') {
            current.push(part);
            match fs::create_dir(&current) {
                Err(error) if error.kind() != io::ErrorKind::AlreadyExists => return Err(error.into()),
                _ => check_entry(&current, true)?,
            }
        }
        Ok(destination)
    }

    /// Adds a record, or replaces the one saved earlier, and keeps every other byte of the Inbox.
    pub fn update_inbox(&self, record: &str, prior: Option<&str>) -> Result<&'static str> {
        let inbox = self.inbox();
        let before = read_text(&inbox)?;
        let (bom, text) = match before.strip_prefix('\u{feff}') {
            Some(text) => ("\u{feff}", text),
            None => ("", before.as_str()),
        };
        let mut rows = Vec::new();
        let mut start = 0;
        for ending in LINE_ENDING.find_iter(text) {
            rows.push((start, ending.start()));
            start = ending.end();
        }
        rows.push((start, text.len()));
        let duplicate = rows.iter().any(|&(from, to)| &text[from..to] == record);
        if duplicate && (prior.is_none() || prior == Some(record)) {
            return Ok("duplicate");
        }
        let updated = if let Some(prior) = prior {
            let mut matches = rows.iter().filter(|&&(from, to)| &text[from..to] == prior);
            let first = matches.next();
            if duplicate && first.is_none() {
                return Ok("duplicate");
            }
            let (Some(&(from, to)), None, false) = (first, matches.next(), duplicate) else {
                return fail(EDIT_CONFLICT, "conflict");
            };
            format!("{bom}{}{record}{}", &text[..from], &text[to..])
        } else {
            let ending = LINE_ENDING.find(text).map_or("\n", |found| found.as_str());
            let finished = text.ends_with(['\r', '\n']);
            let before_record = if text.is_empty() || finished { "" } else { ending };
            let after_record = if finished { ending } else { "" };
            format!("{bom}{text}{before_record}{record}{after_record}")
        };
        let stage = Stage::write(&self.root, ".plaindo-capture-", &updated)?;
        pause_for_test("1")?;
        stage.replace(&inbox, &before)?;
        Ok("saved")
    }
}

pub fn resolve_within_files(root: &Path, relative: &str, allow_files: bool) -> Result<PathBuf> {
    let parts: Vec<&str> = relative.split('/').collect();
    if parts[0] != "files" || (parts.len() == 1 && !allow_files) {
        return fail("Choose a folder inside the collection’s files folder.", "permission");
    }
    // Collections move between systems, so every system refuses the names that Windows cannot store.
    let invalid = |part: &&str| {
        part.is_empty()
            || part.ends_with(['.', ' '])
            || part.contains(|c: char| c < ' ' || r#"<>:"/\|?*"#.contains(c))
            || RESERVED.is_match(part)
    };
    if parts.iter().any(invalid) {
        return fail("The relative path is invalid.", "permission");
    }
    Ok(parts.iter().fold(root.to_path_buf(), |path, part| path.join(part)))
}

// Process tests exercise both sides of the final read with an external editor.
fn pause_for_test(point: &str) -> Result<()> {
    if std::env::var("PLAINDO_HELPER_PAUSE_BEFORE_REPLACE").as_deref() == Ok(point)
        && std::env::args_os().nth(1).is_some_and(|arg| arg == "--test-settings")
    {
        use std::io::Read;
        eprintln!("Ready to replace Inbox");
        io::stdin().read_exact(&mut [0])?;
    }
    Ok(())
}

fn read_text(path: &Path) -> Result<String> {
    check_entry(path, false)?;
    match String::from_utf8(fs::read(path)?) {
        Ok(text) if !text.contains('\0') => Ok(text),
        _ => fail("The Inbox must be a readable UTF-8 text file.", "input"),
    }
}

/// A complete temporary file next to its destination. Dropping it before it is placed removes it.
pub struct Stage(PathBuf);

#[cfg(windows)]
fn wide(path: &Path) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    path.as_os_str().encode_wide().chain([0]).collect()
}

impl Stage {
    pub fn write(folder: &Path, prefix: &str, text: &str) -> Result<Stage> {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
        let path = folder.join(format!("{prefix}{}-{nanos}.tmp", std::process::id()));
        let mut file = OpenOptions::new().write(true).create_new(true).open(&path)?;
        let stage = Stage(path);
        file.write_all(text.as_bytes())?;
        file.sync_all()?;
        Ok(stage)
    }

    pub fn publish(self, target: &Path) -> io::Result<()> {
        fs::rename(&self.0, target)
    }

    /// Keep the displaced file until its bytes have been checked, even if an editor
    /// replaced the Inbox between our final read and the operating system call.
    #[cfg(any(windows, target_os = "linux"))]
    fn replace(mut self, target: &Path, before: &str) -> Result<()> {
        #[cfg(not(windows))]
        fs::set_permissions(&self.0, fs::metadata(target)?.permissions())?;
        if read_text(target)? != before {
            return fail("The Inbox changed before saving. Try saving again.", "conflict");
        }
        pause_for_test("exchange")?;
        #[cfg(windows)]
        let displaced = {
            use windows_sys::Win32::Storage::FileSystem::ReplaceFileW;
            let backup = self.0.with_extension("inbox-backup");
            let (target, stage, saved) = (wide(target), wide(&self.0), wide(&backup));
            // SAFETY: all three strings are null-terminated and outlive the call.
            let replaced = unsafe {
                ReplaceFileW(target.as_ptr(), stage.as_ptr(), saved.as_ptr(), 0, std::ptr::null(), std::ptr::null())
            };
            if replaced == 0 {
                return Err(io::Error::last_os_error().into());
            }
            self.0.clear();
            backup
        };
        #[cfg(target_os = "linux")]
        let displaced = {
            use std::ffi::CString;
            use std::os::unix::ffi::OsStrExt;
            let name = |path: &Path| CString::new(path.as_os_str().as_bytes()).map_err(io::Error::other);
            let (stage, inbox) = (name(&self.0)?, name(target)?);
            // SAFETY: both paths are live C strings. Exchange never discards either file.
            let result = unsafe {
                libc::syscall(libc::SYS_renameat2, libc::AT_FDCWD, stage.as_ptr(),
                    libc::AT_FDCWD, inbox.as_ptr(), libc::RENAME_EXCHANGE)
            };
            if result != 0 {
                return Err(io::Error::last_os_error().into());
            }
            std::mem::take(&mut self.0)
        };
        if read_text(&displaced).as_deref().ok() != Some(before) {
            let name = displaced.file_name().unwrap_or_default().to_string_lossy();
            return fail(&format!("The Inbox changed during saving. Review the other version in {name} before retrying."), "recovery");
        }
        fs::remove_file(displaced)?;
        #[cfg(not(windows))]
        if let Some(folder) = target.parent() {
            let _ = File::open(folder).and_then(|folder| folder.sync_all());
        }
        Ok(())
    }

    #[cfg(not(any(windows, target_os = "linux")))]
    fn replace(self, _target: &Path, _before: &str) -> Result<()> {
        fail("This system cannot exchange Inbox files safely.", "permission")
    }

    /// Creates a file that must not exist yet. Returns false when another file has the name.
    pub fn create(self, target: &Path) -> Result<bool> {
        #[cfg(windows)]
        let placed = {
            use windows_sys::Win32::Storage::FileSystem::MoveFileExW;
            let (from, to) = (wide(&self.0), wide(target));
            // SAFETY: both strings are null-terminated and outlive the call. Without flags an existing file is kept.
            match unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 0) } {
                0 => Err(io::Error::last_os_error()),
                _ => Ok(()),
            }
        };
        #[cfg(not(windows))]
        let placed = match fs::hard_link(&self.0, target) {
            // Some shared folders have no hard links. Reserve the name first so nothing is overwritten.
            Err(error) if error.kind() != io::ErrorKind::AlreadyExists => OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(target)
                .and_then(|_| fs::rename(&self.0, target).inspect_err(|_| drop(fs::remove_file(target)))),
            result => result,
        };
        match placed {
            Ok(()) => Ok(true),
            Err(_) if fs::symlink_metadata(target).is_ok() => Ok(false),
            Err(error) => Err(error.into()),
        }
    }
}

impl Drop for Stage {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

pub fn lock(settings: &Path) -> Result<File> {
    lock_file(&settings.with_extension("lock"))
}

/// The system releases the lock if the helper stops.
fn lock_file(path: &Path) -> Result<File> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let file = OpenOptions::new().write(true).create(true).truncate(false).open(path)?;
    let started = Instant::now();
    loop {
        match file.try_lock() {
            Ok(()) => {
                // Uninstall may have unlinked the idle lock while this capture was waiting.
                #[cfg(unix)]
                if std::os::unix::fs::MetadataExt::nlink(&file.metadata()?) == 0 {
                    return fail("The helper was removed during capture.", "conflict");
                }
                return Ok(file);
            }
            Err(fs::TryLockError::WouldBlock) if started.elapsed() < Duration::from_secs(15) => {
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(fs::TryLockError::WouldBlock) => return fail("Another capture is in progress.", "conflict"),
            Err(fs::TryLockError::Error(error)) => return Err(error.into()),
        }
    }
}
