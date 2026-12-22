//! The screenshot of a Ctrl+V, read for the console.
//!
//! WebKitGTK hands the page an empty `paste` event when the clipboard holds an
//! image, and refuses it the asynchronous clipboard: the page knows something
//! was pasted, never what. The app reads the image instead, asked from that
//! event only, and `paste.js` plays the paste again with the image in it.
//!
//! One command, that reads one kind of thing: the clipboard's PNG, which is
//! what a screenshot is — never its text, and nothing is written. The window
//! shows a page served over HTTP, so the command is allowed to the console's
//! address and to no other page the window may come to show.

use tauri::{ipc::CapabilityBuilder, utils::url::UrlPattern, AppHandle, Manager, Url};

/// Run in the window before the page's own scripts. It gets the image in
/// base64: the console's Content-Security-Policy keeps Tauri's answers on the
/// channel where raw bytes travel as a list of numbers.
pub const REPLAY: &str = include_str!("paste.js");

/// Lets the pages of the console at `address` ask for the image, in this window.
/// Says whether it could: Tauri panics on a pattern it cannot read, and an
/// odd address is worth a paste that fails, not an app that does.
pub fn allow(app: &AppHandle, window: &str, address: &Url) -> bool {
    let pages = pages(address);
    pages.parse::<UrlPattern>().is_ok()
        && app
            .add_capability(
                CapabilityBuilder::new("paste")
                    .local(false)
                    .remote(pages)
                    .window(window)
                    .permission("allow-pasted-image"),
            )
            .is_ok()
}

/// Every page at the scheme, host and port of an address, as a URL pattern —
/// where a colon starts a name, unless escaped: `[::1]` has two.
fn pages(address: &Url) -> String {
    let host = address.host_str().unwrap_or_default().replace(':', "\\:");
    let port = address
        .port()
        .map(|port| format!(":{port}"))
        .unwrap_or_default();
    format!("{}://{host}{port}/*", address.scheme())
}

/// The clipboard's image, a PNG in base64; None when it holds none.
#[cfg(target_os = "linux")]
#[tauri::command(async)]
pub fn pasted_image(app: AppHandle) -> Result<Option<String>, String> {
    use std::{sync::mpsc, time::Duration};

    let (give, given) = mpsc::channel();
    // GTK is the main thread's; the wait for whoever holds the image is not.
    app.run_on_main_thread(move || {
        gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD).request_contents(
            &gtk::gdk::Atom::intern("image/png"),
            move |_, selection| {
                let image = selection.data();
                let _ = give.send(
                    (!image.is_empty()).then(|| gtk::glib::base64_encode(&image).to_string()),
                );
            },
        );
    })
    .map_err(|error| error.to_string())?;
    given
        .recv_timeout(Duration::from_secs(10))
        .map_err(|_| "the clipboard did not answer".to_string())
}

/// The other systems' webviews give the page the image themselves.
#[cfg(not(target_os = "linux"))]
#[tauri::command]
pub fn pasted_image() -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_console_s_own_address_is_allowed() {
        let url = |address: &str| Url::parse(address).unwrap();
        for console in [
            "http://127.0.0.1:8787",
            "http://[::1]:8787",
            "https://ponos.example",
        ] {
            let opened = url(&format!("{console}/?view=console&token=secret"));
            let allowed: UrlPattern = pages(&opened).parse().unwrap();
            assert!(allowed.test(&opened));
            assert!(allowed.test(&url(&format!("{console}/console/chats"))));
            assert!(!allowed.test(&url("http://127.0.0.1:9999/")));
            assert!(!allowed.test(&url("https://elsewhere.example/")));
        }
    }
}
