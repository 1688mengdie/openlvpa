use super::{Carry, CrateSpec, Landing, Managed, Seam, SeamBody, SeamDependency, SeamHost, SeamSeed};

static COMPLETION: &[SeamDependency] = &[SeamDependency {
    name: "lvpa-computer-use-completion",
    package: "lvpa-computer-use-completion",
    version: None,
    path: "crates/seams/computer-use-completion",
    declared: "",
    features: &[],
    stands_down: false,
    landing: Landing::SeamModule,
    managed: Managed::Consolidated,
}];

static SEAMS: &[Seam] = &[Seam {
    module: "ocr_completion",
    host: SeamHost::checked(".lvpa/mirror/openbitfun/src/crates/services/computer-use"),
    body: SeamBody::checked("crates/seams/computer-use-completion"),
    seed: SeamSeed::Module,
    seeds: &["lib.rs"],
    dependencies: COMPLETION,
}];

pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src/crates/services/computer-use/src",
    source_tree: "openbitfun",
    package: "openbitfun-computer-use",
    crate_name: "openbitfun_computer_use",
    package_module: None,
    root: None,
    dependencies: COMPLETION,
    seams: SEAMS,
    rules: &[],
    carries: &[
        Carry {
            id: "ocr_waits_on_the_stream_store",
            file: "computer_use/screen_ocr.rs",
            from: "w(w(writer.StoreAsync())?.get())?;",
            to: "w(w(writer.StoreAsync())?.join())?;",
        },
        Carry {
            id: "ocr_waits_on_the_stream_flush",
            file: "computer_use/screen_ocr.rs",
            from: "w(w(writer.FlushAsync())?.get())?;",
            to: "w(w(writer.FlushAsync())?.join())?;",
        },
        Carry {
            id: "ocr_waits_on_the_decoder_creation",
            file: "computer_use/screen_ocr.rs",
            from: "w(w(BitmapDecoder::CreateAsync(&stream))?.get())?",
            to: "w(w(BitmapDecoder::CreateAsync(&stream))?.join())?",
        },
        Carry {
            id: "ocr_waits_on_the_software_decode",
            file: "computer_use/screen_ocr.rs",
            from: "w(w(decoder.GetSoftwareBitmapAsync())?.get())?",
            to: "w(w(decoder.GetSoftwareBitmapAsync())?.join())?",
        },
        Carry {
            id: "ocr_waits_on_the_recognition",
            file: "computer_use/screen_ocr.rs",
            from: "w(w(engine.RecognizeAsync(&software_bitmap))?.get())?",
            to: "w(w(engine.RecognizeAsync(&software_bitmap))?.join())?",
        },
    ],
};
