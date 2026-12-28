// SPDX-License-Identifier: MIT
//! The Start menu shortcut with its shortcut keys, and a short notification.

use std::path::Path;
use std::time::{Duration, Instant};
use windows::Win32::Foundation::WAIT_OBJECT_0;
use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, IPersistFile, STGM_READ};
use windows::Win32::UI::Shell::{
    IShellLinkW, NIF_ICON, NIF_INFO, NIF_TIP, NIIF_NONE, NIM_ADD, NIM_DELETE, NIM_MODIFY, NIM_SETVERSION,
    NOTIFYICON_VERSION_4, NOTIFYICONDATAW, ShellLink, Shell_NotifyIconW,
};
use windows::Win32::UI::WindowsAndMessaging::{
    ASFW_ANY, AllowSetForegroundWindow, CreateWindowExW, DestroyWindow, DispatchMessageW, IDI_APPLICATION,
    LoadIconW, MSG, MWMO_INPUTAVAILABLE, MsgWaitForMultipleObjectsEx, PM_REMOVE, PeekMessageW, QS_ALLINPUT,
    WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
};
use windows::core::{HSTRING, Interface, Result, w};

const MODIFIERS: [(&str, u16); 3] = [("Ctrl", 0x200), ("Alt", 0x400), ("Shift", 0x100)];

/// Reads keys such as `Ctrl+Alt+M`. Ctrl and Alt are required, as Windows does for its own shortcuts.
pub fn parse_keys(text: &str) -> Option<u16> {
    let mut parts = text.split('+').map(str::trim).collect::<Vec<_>>();
    let key = parts.pop()?.to_ascii_uppercase();
    let [key] = key.as_bytes() else { return None };
    let mut value = key.is_ascii_alphanumeric().then_some(u16::from(*key))?;
    for part in parts {
        value |= MODIFIERS.iter().find(|(name, _)| name.eq_ignore_ascii_case(part))?.1;
    }
    (value & 0x600 == 0x600).then_some(value)
}

fn keys_text(value: u16) -> Option<String> {
    let key = char::from((value & 0xff) as u8);
    let names = MODIFIERS.iter().filter(|(_, bit)| value & bit != 0).map(|(name, _)| format!("{name}+")).collect::<String>();
    key.is_ascii_alphanumeric().then(|| format!("{names}{key}"))
}

fn shell_link() -> Result<IShellLinkW> {
    // SAFETY: COM is initialized for this thread first. A second initialization is harmless, and the process ends soon after.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
    }
}

pub fn write_shortcut(file: &Path, program: &Path, arguments: &str, about: &str, keys: u16) -> Result<()> {
    let link = shell_link()?;
    // SAFETY: every string outlives its call.
    unsafe {
        link.SetPath(&HSTRING::from(program))?;
        link.SetArguments(&HSTRING::from(arguments))?;
        link.SetDescription(&HSTRING::from(about))?;
        link.SetHotkey(keys)?;
        link.cast::<IPersistFile>()?.Save(&HSTRING::from(file), true)
    }
}

pub fn shortcut_keys(file: &Path) -> Option<String> {
    let link = shell_link().ok()?;
    // SAFETY: the string outlives its call.
    unsafe {
        link.cast::<IPersistFile>().ok()?.Load(&HSTRING::from(file), STGM_READ).ok()?;
        keys_text(link.GetHotkey().ok()?)
    }
}

/// PlainDo starts the helper from its own window, so the helper may pass on the right to come to the front.
pub fn let_others_come_forward() {
    // SAFETY: the call takes no pointers. If Windows refuses, MailCraft's taskbar button lights up instead.
    let _ = unsafe { AllowSetForegroundWindow(ASFW_ANY) };
}

fn copy_text(target: &mut [u16], text: &str) {
    let last = target.len() - 1;
    for (place, unit) in target[..last].iter_mut().zip(text.encode_utf16()) {
        *place = unit;
    }
}

/// Shows a notification for a few seconds. It needs no registration, unlike the other kinds.
pub fn notify(text: &str) {
    // SAFETY: the structure is complete, and the window and icon live until the process ends.
    unsafe {
        let Ok(window) = CreateWindowExW(WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW, w!("STATIC"), w!("PlainDo Capture Helper"),
            WS_POPUP, 0, 0, 0, 0, None, None, None, None) else {
            return;
        };
        let mut data = NOTIFYICONDATAW {
            cbSize: size_of::<NOTIFYICONDATAW>() as u32,
            hWnd: window,
            uID: 1,
            uFlags: NIF_ICON | NIF_TIP,
            hIcon: LoadIconW(None, IDI_APPLICATION).unwrap_or_default(),
            dwInfoFlags: NIIF_NONE,
            ..Default::default()
        };
        copy_text(&mut data.szTip, "PlainDo");
        copy_text(&mut data.szInfoTitle, "PlainDo");
        copy_text(&mut data.szInfo, text);
        if Shell_NotifyIconW(NIM_ADD, &data).as_bool() {
            data.Anonymous.uVersion = NOTIFYICON_VERSION_4;
            let _ = Shell_NotifyIconW(NIM_SETVERSION, &data);
            data.uFlags = NIF_INFO;
            if Shell_NotifyIconW(NIM_MODIFY, &data).as_bool() {
                // Explorer can message the hidden owner while it displays the notification.
                let deadline = Instant::now() + Duration::from_secs(10);
                let mut message = MSG::default();
                while Instant::now() < deadline {
                    let remaining = deadline.saturating_duration_since(Instant::now());
                    if MsgWaitForMultipleObjectsEx(None, remaining.as_millis() as u32, QS_ALLINPUT, MWMO_INPUTAVAILABLE) != WAIT_OBJECT_0 {
                        break;
                    }
                    while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                        let _ = DispatchMessageW(&message);
                    }
                }
            }
            let _ = Shell_NotifyIconW(NIM_DELETE, &data);
        }
        let _ = DestroyWindow(window);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcut_keys_read_and_write() {
        assert_eq!(parse_keys("Ctrl+Alt+M"), Some(0x064d));
        assert_eq!(parse_keys("ctrl + alt + shift + 7"), Some(0x0737));
        for keys in ["Ctrl+Alt+M", "Ctrl+Alt+Shift+7"] {
            assert_eq!(keys_text(parse_keys(keys).unwrap()).as_deref(), Some(keys));
        }
        for keys in ["", "M", "Ctrl+M", "Ctrl+Alt", "Ctrl+Alt+F5", "Ctrl+Alt+Win+M", "Ctrl+Alt+Μ"] {
            assert_eq!(parse_keys(keys), None, "{keys}");
        }
    }
}
