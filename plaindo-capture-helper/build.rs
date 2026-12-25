// SPDX-License-Identifier: MIT
/// Writes the version into the Windows program. PlainDo reads it before it asks for the MailCraft connection.
fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut resource = winresource::WindowsResource::new();
        resource.set("ProductName", "PlainDo Capture Helper").set("FileDescription", "PlainDo Capture Helper");
        resource.compile().expect("the Windows version information could not be compiled");
    }
}
