// Runs at compile time, before main.rs is built.
// Tauri uses it to read tauri.conf.json and embed the icons and settings.
fn main() {
    tauri_build::build()
}
