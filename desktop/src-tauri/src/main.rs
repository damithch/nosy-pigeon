// ─────────────────────────────────────────────────────────────────────────
// The pigeon's BRAIN (Rust backend).
//
// The web page that draws the pigeon can't see your other apps, because
// browsers are sandboxed for safety. This Rust side runs as a normal
// program, so it CAN ask the operating system what you're doing. Every few
// seconds it works out a "mood" and sends it to the page as an event.
// ─────────────────────────────────────────────────────────────────────────

// In release builds on Windows, don't open a black console window next to the app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::{thread, time::Duration};
use tauri::{Emitter, Manager};

/// How often the pigeon checks on you.
const CHECK_EVERY: Duration = Duration::from_secs(3);

/// No keyboard or mouse input for this long means you've wandered off.
const IDLE_AFTER_SECS: u64 = 120;

/// If the front window's title contains any of these, you're "distracted".
/// (Version 2 will move this list into a settings screen.)
const DISTRACTIONS: &[&str] = &[
    "youtube", "reddit", "netflix", "twitch", "tiktok", "instagram",
    "facebook", "twitter", " / x", "9gag",
];

/// The message sent to the web page. `Serialize` turns it into JSON:
/// { "mood": "distracted", "window_title": "Cats - YouTube", "idle_secs": 0 }
#[derive(Clone, Serialize)]
struct MoodUpdate {
    mood: &'static str,
    window_title: String,
    idle_secs: u64,
}

/// Ask the OS two questions and decide how the pigeon should feel.
fn read_mood() -> MoodUpdate {
    // 1) Seconds since the last keypress or mouse move. On error, assume 0.
    let idle_secs = user_idle::UserIdle::get_time()
        .map(|t| t.as_seconds())
        .unwrap_or(0);

    // 2) The title of the window you're looking at, such as "Cats - YouTube - Firefox".
    let window_title = active_win_pos_rs::get_active_window()
        .map(|w| w.title)
        .unwrap_or_default();

    // 3) Decide.
    let mood = decide(idle_secs, &window_title);
    MoodUpdate { mood, window_title, idle_secs }
}

/// The decision itself, kept separate from the OS calls so it can be tested.
/// The order matters: being away beats everything else.
fn decide(idle_secs: u64, window_title: &str) -> &'static str {
    let lower = window_title.to_lowercase();
    if idle_secs >= IDLE_AFTER_SECS {
        "idle"
    } else if DISTRACTIONS.iter().any(|d| lower.contains(d)) {
        "distracted"
    } else {
        "focused"
    }
}

// Run with: cargo test
#[cfg(test)]
mod tests {
    use super::decide;

    #[test]
    fn working_is_focused() {
        assert_eq!(decide(5, "main.rs - Visual Studio Code"), "focused");
    }

    #[test]
    fn youtube_is_distracting_in_any_case() {
        assert_eq!(decide(5, "Funny Cats - YouTube - Mozilla Firefox"), "distracted");
        assert_eq!(decide(5, "REDDIT - Google Chrome"), "distracted");
    }

    #[test]
    fn being_away_beats_everything() {
        assert_eq!(decide(500, "Funny Cats - YouTube"), "idle");
    }
}

fn main() {
    tauri::Builder::default()
        // `setup` runs once, after the window exists and before it's shown.
        .setup(|app| {
            let window = app
                .get_webview_window("pigeon")
                .expect("the 'pigeon' window from tauri.conf.json");

            // Stretch the transparent window over the whole main screen,
            // so the pigeon can walk anywhere.
            if let Some(monitor) = window.primary_monitor()? {
                window.set_position(*monitor.position())?;
                window.set_size(*monitor.size())?;
            }

            // Click-through: mouse clicks pass through the window to your
            // apps below, as if it weren't there. (Version 2 will make the
            // pigeon itself clickable.)
            window.set_ignore_cursor_events(true)?;

            // Start the watcher on a background thread so it never freezes
            // the window. `handle` is a cheap reference to the running app
            // that we can move into the thread.
            let handle = app.handle().clone();
            thread::spawn(move || loop {
                let update = read_mood();

                // Only printed when running in dev mode, so you can watch it think.
                #[cfg(debug_assertions)]
                println!(
                    "[pigeon] mood={:<10} idle={:>4}s window={:?}",
                    update.mood, update.idle_secs, update.window_title
                );

                // Send the event named "mood" to the page (pigeon.js listens for it).
                let _ = handle.emit("mood", update);
                thread::sleep(CHECK_EVERY);
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Nosy Pigeon");
}
