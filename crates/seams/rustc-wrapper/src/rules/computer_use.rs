use super::{Carry, CrateSpec};

/// The OCR pass this crate reads a screen through waits on the async objects of the series the
/// host resolves, and that series waits through `join` while the tree still names `get`: each
/// statement is carried to the call the series ships, and no return type is restated.
pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src/crates/services/computer-use/src",
    source_tree: "openbitfun",
    package: "openbitfun-computer-use",
    crate_name: "openbitfun_computer_use",
    package_module: None,
    root: None,
    dependencies: &[],
    seams: &[],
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
