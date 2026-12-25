//! Ponos on the desktop: the console in a window of its own, and Ponos's
//! state in the system tray, by the clock.
//!
//! A shell around the console, not a second one: the window loads the page
//! it serves, whichever program does, and the icon asks the same console one
//! question every few seconds (`/api/desktop`). Nothing of the board is kept
//! here — what the icon shows is what the console said last.
//!
//! The icon lives longer than the window: closing the window hides it, and the
//! app only ends from the menu. A second launch brings the window back rather
//! than starting a second icon, and the app starts with the session, hidden.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod console;
mod paste;
mod status;
mod words;

use std::{
    collections::HashSet,
    fs,
    process::Command,
    sync::{
        mpsc::{self, Sender},
        Mutex,
    },
    thread,
    time::Duration,
};

use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_notification::NotificationExt;

use console::Console;
use status::{Look, Seen};
use words::Words;

const TRAY: &str = "ponos";
const WINDOW: &str = "main";
/// How often the console is asked: often enough that a blocked ticket is on
/// the icon before anyone looks, rarely enough that the console never notices.
const EVERY: Duration = Duration::from_secs(5);
/// How many blocked tickets the menu lists before it says how many more.
const LISTED: usize = 8;
/// Given to the launch the session starts: the icon, without the window.
const HIDDEN: &str = "--hidden";

/// What was shown last, so that only a change redraws or rings.
#[derive(Default)]
struct Shown {
    seen: Option<Seen>,
    look: Option<(Look, bool)>,
    /// The blocked tickets of the last answer — None before the first one, so
    /// that the tickets already blocked when the app starts do not all ring.
    blocked: Option<HashSet<String>>,
    /// Whether the window has been pointed at the console yet.
    reached: bool,
    /// The addresses already allowed to ask for a pasted image.
    allowed: HashSet<String>,
}

/// Wakes the watcher before its time: after a restart, the icon follows at once.
struct Nudge(Mutex<Sender<()>>);

fn main() {
    let hidden = std::env::args().any(|argument| argument == HIDDEN);
    tauri::Builder::default()
        // First, as the plugin asks: a second launch is stopped before it
        // builds anything, and the first one shows its window instead.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![HIDDEN]),
        ))
        .invoke_handler(tauri::generate_handler![paste::pasted_image])
        .manage(Mutex::new(Shown::default()))
        .setup(move |app| {
            start_with_the_session_once(app.handle());
            WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("index.html".into()))
                .title("Ponos")
                .inner_size(1280.0, 840.0)
                .min_inner_size(420.0, 480.0)
                .visible(!hidden)
                .initialization_script(paste::REPLAY)
                .build()?;
            let words = Words::of_the_session();
            let first = Seen::Unreachable(status::Trouble::Down);
            TrayIconBuilder::with_id(TRAY)
                .icon(face(Look::Stopped, false))
                .menu(&menu(app.handle(), &first, &words, "")?)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| chosen(app, event.id().as_ref()))
                .on_tray_icon_event(|tray, event| {
                    // Windows and macOS: a left click opens the window, the
                    // right one the menu. Linux's indicators only have the menu.
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show(tray.app_handle());
                    }
                })
                .build(app)?;
            let (nudge, woken) = mpsc::channel();
            app.manage(Nudge(Mutex::new(nudge)));
            let handle = app.handle().clone();
            thread::spawn(move || loop {
                let console = Console::find();
                let seen = status::ask(&console);
                let app = handle.clone();
                let _ = handle.run_on_main_thread(move || apply(&app, seen, &console));
                let _ = woken.recv_timeout(EVERY);
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("the desktop app could not start");
}

/// The icon, its menu, the notification and the window, after an answer.
fn apply(app: &AppHandle, seen: Seen, console: &Console) {
    let words = Words::of_the_session();
    let shown = app.state::<Mutex<Shown>>();
    let mut shown = shown
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let window = app.get_webview_window(WINDOW);

    if let Some(window) = &window {
        // Not before the window is shown: started with the session, the app
        // is the icon alone, and the console's page in a hidden window is a
        // web process of a few hundred megabytes nobody looks at.
        let visible = window.is_visible().unwrap_or(false);
        if seen.reached() && !shown.reached && visible {
            if let Ok(address) = Url::parse(&console.page("/")) {
                shown.reached = enter(app, &window, address, &mut shown.allowed);
            }
        } else if !shown.reached {
            // The page waiting in the window says what the icon says.
            let said =
                serde_json::to_string(&words.summary(&seen, &console.base)).unwrap_or_default();
            let french = words.french;
            let _ = window.eval(&format!(
                "window.waiting && window.waiting({said}, {french})"
            ));
        }
    }

    if let Seen::Answer(_) = &seen {
        let now: HashSet<String> = seen
            .blocked()
            .iter()
            .map(|ticket| ticket.id.clone())
            .collect();
        if let Some(before) = &shown.blocked {
            for ticket in seen
                .blocked()
                .iter()
                .filter(|ticket| !before.contains(&ticket.id))
            {
                let (title, body) = words.notification(ticket);
                let _ = app.notification().builder().title(title).body(body).show();
            }
        }
        shown.blocked = Some(now);
    }

    let Some(tray) = app.tray_by_id(TRAY) else {
        return;
    };
    let sharp = window
        .and_then(|window| window.scale_factor().ok())
        .unwrap_or(1.0)
        > 1.0;
    let look = (seen.look(), sharp);
    if shown.look != Some(look) {
        let _ = tray.set_icon(Some(face(look.0, sharp)));
        shown.look = Some(look);
    }
    if shown.seen.as_ref() != Some(&seen) {
        let summary = words.summary(&seen, &console.base);
        let _ = tray.set_tooltip(Some(&summary));
        // A Linux indicator shows no tooltip: the number of blocked tickets
        // goes beside the icon instead, and the sentence heads the menu.
        let count = seen.blocked().len();
        let _ = tray.set_title(if seen.look() == Look::Blocked {
            Some(count.to_string())
        } else {
            None
        });
        if let Ok(menu) = menu(app, &seen, &words, &console.base) {
            let _ = tray.set_menu(Some(menu));
        }
        shown.seen = Some(seen);
    }
}

fn menu(
    app: &AppHandle,
    seen: &Seen,
    words: &Words,
    address: &str,
) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::new(app)?;
    menu.append(&MenuItem::with_id(
        app,
        "summary",
        words.summary(seen, address),
        false,
        None::<&str>,
    )?)?;
    menu.append(&MenuItem::with_id(
        app,
        "daemon",
        words.daemon(seen),
        false,
        None::<&str>,
    )?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(
        app,
        "open",
        words.open(),
        true,
        None::<&str>,
    )?)?;
    let blocked = seen.blocked();
    if !blocked.is_empty() {
        menu.append(&PredefinedMenuItem::separator(app)?)?;
        menu.append(&MenuItem::with_id(
            app,
            "blocked",
            words.blocked_header(),
            false,
            None::<&str>,
        )?)?;
        for ticket in blocked.iter().take(LISTED) {
            let id = format!("ticket:{}", ticket.id);
            menu.append(&MenuItem::with_id(
                app,
                id,
                words.ticket(ticket),
                true,
                None::<&str>,
            )?)?;
        }
        if blocked.len() > LISTED {
            let more = words.more(blocked.len() - LISTED);
            menu.append(&MenuItem::with_id(app, "more", more, true, None::<&str>)?)?;
        }
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(
        app,
        "restart",
        words.restart(),
        true,
        None::<&str>,
    )?)?;
    let starts = app.autolaunch().is_enabled().unwrap_or(false);
    menu.append(&CheckMenuItem::with_id(
        app,
        "autostart",
        words.autostart(),
        true,
        starts,
        None::<&str>,
    )?)?;
    menu.append(&MenuItem::with_id(
        app,
        "quit",
        words.quit(),
        true,
        None::<&str>,
    )?)?;
    Ok(menu)
}

fn chosen(app: &AppHandle, id: &str) {
    match id {
        "open" | "more" => show(app),
        "restart" => restart(app),
        "autostart" => {
            let autolaunch = app.autolaunch();
            let _ = if autolaunch.is_enabled().unwrap_or(false) {
                autolaunch.disable()
            } else {
                autolaunch.enable()
            };
        }
        "quit" => app.exit(0),
        _ => {
            if let Some(ticket) = id.strip_prefix("ticket:") {
                open(app, &format!("/?view=console/tickets/read/{ticket}"));
            }
        }
    }
}

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    // The console is loaded the first time the window shows: ask now.
    nudge(app);
}

fn nudge(app: &AppHandle) {
    if let Some(nudge) = app.try_state::<Nudge>() {
        let _ = nudge.0.lock().map(|sender| sender.send(()));
    }
}

/// The window pointed at a page of the console, whose address may then ask for
/// a pasted image — allowed once each, as Tauri keeps every permission it is given.
fn enter(
    app: &AppHandle,
    window: &WebviewWindow,
    address: Url,
    allowed: &mut HashSet<String>,
) -> bool {
    let console = address.origin().ascii_serialization();
    if !allowed.contains(&console) && paste::allow(app, WINDOW, &address) {
        allowed.insert(console);
    }
    window.navigate(address).is_ok()
}

/// A page of the console in the window, brought to the front.
fn open(app: &AppHandle, path: &str) {
    if let Some(window) = app.get_webview_window(WINDOW) {
        if let Ok(address) = Url::parse(&Console::find().page(path)) {
            let shown = app.state::<Mutex<Shown>>();
            let mut shown = shown
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if enter(app, &window, address, &mut shown.allowed) {
                // The console is in the window now: the watcher leaves it there.
                shown.reached = true;
            }
        }
    }
    show(app);
}

/// `systemctl --user restart ponos.service`, off the main thread: the unit
/// takes the time it takes to let its sessions go.
fn restart(app: &AppHandle) {
    let app = app.clone();
    thread::spawn(move || {
        let restarted = Command::new("systemctl")
            .args(["--user", "restart", "ponos.service"])
            .status()
            .map(|status| status.success())
            .unwrap_or(false);
        if !restarted {
            let (title, body) = Words::of_the_session().restart_failed();
            let _ = app.notification().builder().title(title).body(body).show();
        }
        nudge(&app);
    });
}

/// The app starts with the session, once it has been launched by hand: the
/// first launch turns it on, and the menu's checkbox is the only one to turn
/// it off — which the next launch then leaves off.
fn start_with_the_session_once(app: &AppHandle) {
    let Ok(folder) = app.path().app_config_dir() else {
        return;
    };
    let decided = folder.join("autostart-decided");
    if decided.exists() {
        return;
    }
    if app.autolaunch().enable().is_ok() {
        let _ = fs::create_dir_all(&folder);
        let _ = fs::write(decided, "");
    }
}

/// The robot's head in the face of a state — `idle`, `working`, `error`,
/// `sleep` — drawn by `scripts/mascot.mjs` at 24 px and at 48 for a HiDPI panel.
fn face(look: Look, sharp: bool) -> Image<'static> {
    let bytes: &'static [u8] = match (look, sharp) {
        (Look::Idle, false) => include_bytes!("../icons/tray/idle.png"),
        (Look::Idle, true) => include_bytes!("../icons/tray/idle@2x.png"),
        (Look::Working, false) => include_bytes!("../icons/tray/working.png"),
        (Look::Working, true) => include_bytes!("../icons/tray/working@2x.png"),
        (Look::Blocked, false) => include_bytes!("../icons/tray/blocked.png"),
        (Look::Blocked, true) => include_bytes!("../icons/tray/blocked@2x.png"),
        (Look::Stopped, false) => include_bytes!("../icons/tray/stopped.png"),
        (Look::Stopped, true) => include_bytes!("../icons/tray/stopped@2x.png"),
    };
    Image::from_bytes(bytes).expect("the tray icons are PNGs")
}
