fn main() {
    // Named here, the command is refused to every page until a capability
    // allows it: `paste::allow` gives it to the console's address alone.
    let commands = tauri_build::AppManifest::new().commands(&["pasted_image"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("the desktop app could not be prepared");
}
