use super::{CrateSpec, Locate, Rule};

const AWAIT_STORE: &str = "            w(w(writer.StoreAsync())?.get())?;";

const AWAIT_STORE_JOINED: &str = "            w(w(writer.StoreAsync())?.join())?;";

const AWAIT_FLUSH: &str = "            w(w(writer.FlushAsync())?.get())?;";

const AWAIT_FLUSH_JOINED: &str = "            w(w(writer.FlushAsync())?.join())?;";

const AWAIT_DECODE: &str = "            let decoder = w(w(BitmapDecoder::CreateAsync(&stream))?.get())?;";

const AWAIT_DECODE_JOINED: &str = "            let decoder = w(w(BitmapDecoder::CreateAsync(&stream))?.join())?;";

const AWAIT_BITMAP: &str = "            let software_bitmap = w(w(decoder.GetSoftwareBitmapAsync())?.get())?;";

const AWAIT_BITMAP_JOINED: &str = "            let software_bitmap = w(w(decoder.GetSoftwareBitmapAsync())?.join())?;";

const AWAIT_OCR: &str = "            let ocr_result = w(w(engine.RecognizeAsync(&software_bitmap))?.get())?;";

const AWAIT_OCR_JOINED: &str = "            let ocr_result = w(w(engine.RecognizeAsync(&software_bitmap))?.join())?;";

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: "src/crates/services/computer-use",
    source_dir: "src/crates/services/computer-use/src",
    source_tree: "openbitfun",
    package: "openbitfun-computer-use",
    crate_name: "openbitfun_computer_use",
    package_module: None,
    read_edges: &[],
    dependencies: &[],
    seams: &[],
    rules: &[
        Rule {
            id: "computer_use.ocr.awaits_the_store",
            file: "computer_use/screen_ocr.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: AWAIT_STORE,
                to: AWAIT_STORE_JOINED,
                seam: "",
            }),
        },
        Rule {
            id: "computer_use.ocr.awaits_the_flush",
            file: "computer_use/screen_ocr.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: AWAIT_FLUSH,
                to: AWAIT_FLUSH_JOINED,
                seam: "",
            }),
        },
        Rule {
            id: "computer_use.ocr.awaits_the_decode",
            file: "computer_use/screen_ocr.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: AWAIT_DECODE,
                to: AWAIT_DECODE_JOINED,
                seam: "",
            }),
        },
        Rule {
            id: "computer_use.ocr.awaits_the_bitmap",
            file: "computer_use/screen_ocr.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: AWAIT_BITMAP,
                to: AWAIT_BITMAP_JOINED,
                seam: "",
            }),
        },
        Rule {
            id: "computer_use.ocr.awaits_the_recognition",
            file: "computer_use/screen_ocr.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: AWAIT_OCR,
                to: AWAIT_OCR_JOINED,
                seam: "",
            }),
        },
    ],
};
