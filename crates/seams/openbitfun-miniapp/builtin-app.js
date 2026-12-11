[
    BuiltinMiniAppBundle {
        id: "openalgo",
        version: 1,
        meta_json: include_str!("builtin/assets/openalgo/meta.json"),
        html: include_str!("builtin/assets/openalgo/index.html"),
        css: include_str!("builtin/assets/openalgo/style.css"),
        ui_js: include_str!("builtin/assets/openalgo/ui.js"),
        worker_js: include_str!("builtin/assets/openalgo/worker.js"),
        esm_dependencies_json: include_str!("builtin/assets/openalgo/esm_dependencies.json"),
    },
]
