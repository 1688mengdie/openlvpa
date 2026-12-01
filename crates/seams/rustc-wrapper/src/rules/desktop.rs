use super::{Carry, CrateSpec};

/// The card layer this crate drives the taskbar through reports a Win32 failure as the error the
/// thread last set, and the series the host resolves names that constructor `from_thread` while the
/// tree still names `from_win32`: the call is carried, and no error type is restated.
pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src/apps/desktop/src",
    source_tree: "openbitfun",
    package: "openbitfun-desktop",
    crate_name: "openbitfun_desktop_lib",
    package_module: None,
    root: None,
    dependencies: &[],
    seams: &[],
    rules: &[],
    carries: &[
        Carry {
            id: "card_layer_reports_the_message_failure",
            file: "desktop_cards/desktop_layer.rs",
            from: "            windows::core::Error::from_win32()\n        ));",
            to: "            windows::core::Error::from_thread()\n        ));",
        },
        Carry {
            id: "card_layer_reports_a_failed_style_write",
            file: "desktop_cards/desktop_layer.rs",
            from: "        if previous == 0 && GetLastError().0 != 0 {\n            return Err(windows::core::Error::from_win32().to_string());",
            to: "        if previous == 0 && GetLastError().0 != 0 {\n            return Err(windows::core::Error::from_thread().to_string());",
        },
        Carry {
            id: "card_layer_reports_a_failed_parent_set",
            file: "desktop_cards/desktop_layer.rs",
            from: "        if result.is_err() && GetLastError().0 != 0 {\n            return Err(windows::core::Error::from_win32().to_string());",
            to: "        if result.is_err() && GetLastError().0 != 0 {\n            return Err(windows::core::Error::from_thread().to_string());",
        },
        Carry {
            id: "card_layer_reports_a_failed_style_install",
            file: "desktop_cards/desktop_layer.rs",
            from: "                if previous == 0 && GetLastError().0 != 0 {\n                    return Err(windows::core::Error::from_win32().to_string());",
            to: "                if previous == 0 && GetLastError().0 != 0 {\n                    return Err(windows::core::Error::from_thread().to_string());",
        },
    ],
};
