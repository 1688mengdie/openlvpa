use super::{CrateSpec, Locate, Rule};

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: "src/apps/desktop",
    source_dir: "src/apps/desktop/src",
    source_tree: "openbitfun",
    package: "openbitfun-desktop",
    crate_name: "openbitfun_desktop_lib",
    package_module: None,
    read_edges: &[],
    dependencies: &[],
    seams: &[],
    rules: &[
        Rule {
            id: "desktop.card_layer.reports_the_message_failure",
            file: "desktop_cards/desktop_layer.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "windows::core::Error::from_win32()\n        ));",
                to: "windows::core::Error::from_thread()\n        ));",
                seam: "",
            }),
        },
        Rule {
            id: "desktop.card_layer.reports_a_failed_style_write",
            file: "desktop_cards/desktop_layer.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "        if previous == 0 && GetLastError().0 != 0 {\n            return Err(windows::core::Error::from_win32().to_string());",
                to: "        if previous == 0 && GetLastError().0 != 0 {\n            return Err(windows::core::Error::from_thread().to_string());",
                seam: "",
            }),
        },
        Rule {
            id: "desktop.card_layer.reports_a_failed_parent_set",
            file: "desktop_cards/desktop_layer.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "        if result.is_err() && GetLastError().0 != 0 {\n            return Err(windows::core::Error::from_win32().to_string());",
                to: "        if result.is_err() && GetLastError().0 != 0 {\n            return Err(windows::core::Error::from_thread().to_string());",
                seam: "",
            }),
        },
        Rule {
            id: "desktop.card_layer.reports_a_failed_style_install",
            file: "desktop_cards/desktop_layer.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "                if previous == 0 && GetLastError().0 != 0 {\n                    return Err(windows::core::Error::from_win32().to_string());",
                to: "                if previous == 0 && GetLastError().0 != 0 {\n                    return Err(windows::core::Error::from_thread().to_string());",
                seam: "",
            }),
        },
    ],
};
