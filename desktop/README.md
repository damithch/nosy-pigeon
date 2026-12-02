# 🐦 Nosy Pigeon: desktop edition

A tiny pixel pigeon that lives at the bottom of your screen and keeps an eye on you.

| Your mood | What the pigeon does |
|---|---|
| **focused**: working normally | naps (`zzz`) |
| **distracted**: YouTube, Reddit, Netflix… in front | charges back and forth yelling `HEY!` |
| **idle**: no keyboard or mouse input for 2 min | wanders, pecks the ground, `coo?` |

Built with [Tauri 2](https://tauri.app): a small Rust backend and a plain HTML/JS frontend. It uses about 30–60 MB of RAM.

## Run it

You need **Node.js 18+** and **Rust** (install from https://rustup.rs).

**Windows** also needs Microsoft's C++ Build Tools (Rust uses their linker). Without them the build fails with `link.exe not found`:

```powershell
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

Then open a new terminal. (WebView2 is already part of Windows 10/11.)

**Linux** also needs the WebKitGTK libraries:

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libxss-dev
```

Then, from this `desktop/` folder:

```bash
npm install
```

```bash
npm run dev
```

The first run compiles for a few minutes; later runs take seconds. The terminal prints what the pigeon sees every 3 seconds. Open YouTube to watch it react.

There's no quit button until Version 2. Stop it with **Ctrl+C** in the terminal.

**Just want to see the drawing?** Open `src/index.html` through any local web server and press 1, 2 or 3 to switch moods.

## How it works

```
 src-tauri/src/main.rs  (Rust: the BRAIN)            src/pigeon.js  (JS: the BODY)
 ────────────────────────────────────────           ──────────────────────────────
 every 3s:                                           ~60 times a second:
   idle time? ── user-idle crate                       update(): move, step, peck
   front window title? ── active-win-pos-rs            draw():   paint pixels on canvas
   decide() → "focused" | "distracted" | "idle"
   emit("mood", …)  ─────── event ──────────────▶   listen("mood") → bird.mood
```

- **Why two languages?** The web page is sandboxed, so it can't see other apps. Rust can ask the OS.
- **Why can't you see the window?** `tauri.conf.json` makes it transparent, frameless and always on top, stretched over the whole screen. Only the canvas pixels the pigeon paints are visible.
- **Why can you click through it?** `set_ignore_cursor_events(true)` in `main.rs`.

| File | What it is |
|---|---|
| `src-tauri/tauri.conf.json` | Window settings (transparent, on top, no frame) |
| `src-tauri/src/main.rs` | Watches you and sends moods |
| `src-tauri/capabilities/default.json` | What the page is allowed to do |
| `src/art.js` | The pigeon as pixel-art text: edit the letters to redraw it |
| `src/pigeon.js` | Animation loop, movement and speech bubbles |
| `scripts/make-icon.mjs` | Turns the art into the app icon (`npm run icon`) |

## Tweak it
- Distraction sites: `DISTRACTIONS` in `main.rs`
- Speeds and speech bubbles: `MOODS` in `pigeon.js`
- Idle timeout: `IDLE_AFTER_SECS` in `main.rs`

`cargo test` (inside `src-tauri/`) checks the mood logic.

## macOS note
The first time, macOS asks for **Screen Recording** permission so the app can read window titles. Without it, the pigeon can't tell you're on YouTube.

## Roadmap
- **v2:** tray menu (pause or quit), settings screen for the distraction list, clickable pigeon
- **v3:** pecks at the distracting window, sounds, installers built by GitHub Actions
