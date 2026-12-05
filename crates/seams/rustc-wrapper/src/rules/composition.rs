#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Composition {
    Envelope {
        host: &'static str,
        envelope: &'static str,
        seam: &'static str,
        entry: &'static str,
    },
}

pub fn wrap(text: &str, carried: &str, envelope: &'static str, entry: &'static str) -> Option<String> {
    crate::semantic::nest(text, carried, &crate::semantic::Nest { envelope, entry })
}
