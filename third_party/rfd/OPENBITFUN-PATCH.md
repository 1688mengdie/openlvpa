# Message dialog without ComCtl32 v6

Source: crates.io `rfd` 0.16.1, from <https://github.com/PolyMeilex/rfd>. This copy
retains the published source, manifest, README, CHANGELOG and MIT license. It stands
at the repository root; the mirror carries it at the path the patch edge names, so
`[patch.crates-io]` answers it with this copy rather than with a registry release.

Two source files and two manifest files carry the whole of the rewrite.

`src/backend/win_cid/message_dialog.rs` shows the message dialog through
`MessageBoxW`. The published file built a `TaskDialogIndirect` config and called it,
so the symbol was resolved through `windows-sys/Win32_UI_Controls` and reached the
import table through the feature edge that `tauri-plugin-dialog` states
unconditionally. Windows does not export `TaskDialogIndirect` on a machine without a
ComCtl32 v6 entry point, and the desktop failed at load with "the procedure entry
point TaskDialogIndirect could not be located". The override keeps one `run`: the
level and button set map to the `MB_ICON*` and `MB_*` styles, the parent window
handle and the returned `ID*` code are unchanged, and the `MessageDialogResult`
variants keep their meaning. The three custom-button variants render as the
`MessageBoxW` button set they correspond to (`OkCustom` as `MB_OK`,
`OkCancelCustom` as `MB_OKCANCEL`, `YesNoCancelCustom` as `MB_YESNOCANCEL`), since
`MessageBoxW` carries no per-button text; a custom label is not shown rather than the
dialog failing to open. `TDF_SIZE_TO_CONTENT` and the TaskDialog icons have no
`MessageBoxW` counterpart and leave with the config struct.

`Cargo.toml` states `common-controls-v6 = []`: the feature a dependent states
unconditionally stays writable and expands to no symbols, so no card has to be
rewritten for asking it. `Cargo.toml.orig` keeps the published source of the file
cargo normalized from.

`src/lib.rs` states in the crate documentation that the button set is what Windows
renders and that `common-controls-v6` expands to no symbols. `src/message_dialog.rs` is
the published file: the custom-button variants and their documentation are unchanged,
and the label they carry is what `message_dialog.rs` in the backend does not show.

`src/backend/win_cid/file_dialog/dialog_ffi.rs` is the published file, and it reads
`CoCreateInstance`, `GUID` and the shell dialogs out of the same `windows-sys` features
`Cargo.toml` states: `Win32_Foundation`, `Win32_System_Com`, `Win32_UI_Shell_Common`,
`Win32_UI_Shell` and `Win32_UI_WindowsAndMessaging`.
`src/backend/win_cid/message_dialog.rs` reads the same set, so `Win32_UI_Controls` stands
in neither place and the file dialog keeps its own backend with no imported symbol
besides the five the card names.

Remove this override when upstream `rfd` shows its message dialog without a
`Win32_UI_Controls` edge, or when the product ships the ComCtl32 v6 entry point itself.
Keep the crate outside the product workspace; its dependency closure remains subject to
the resolved feature audit.
