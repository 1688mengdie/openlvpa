use std::fs;
use std::ops::Range;
use std::path::Path;

/// One seam: the file of the crate it lands in, relative to that crate's root, the function it stands in, the statement it
/// addresses, and the text written in that statement's place.
pub struct Seam {
    pub file: String,
    pub function: String,
    pub head: String,
    pub replacement: String,
}

/// The kind of an open delimiter, and the byte that closes it: the three Rust opens, so a walk that tracks them plus the three
/// literals and the two comments reads a statement's extent the way a compiler delimits it.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Open {
    Brace,
    Paren,
    Bracket,
}

impl Open {
    fn of(byte: u8) -> Option<Self> {
        match byte {
            b'{' => Some(Open::Brace),
            b'(' => Some(Open::Paren),
            b'[' => Some(Open::Bracket),
            _ => None,
        }
    }

    fn closes(self) -> u8 {
        match self {
            Open::Brace => b'}',
            Open::Paren => b')',
            Open::Bracket => b']',
        }
    }
}

/// A `fn` item the walk met, with the byte range of its body and of each statement that body holds directly.
struct Body {
    statements: Vec<Range<usize>>,
}

/// One reading of a text's delimiters, literals and comments, byte by byte.
///
/// A seam addresses a `fn` item by name and one statement of its body by the words that statement opens on, and both readings
/// are lexical; what this tracks is exactly what makes a lexical reading wrong — the inside of a string, a character literal, a
/// raw string of any hash count, a line comment, a nested block comment, and a lifetime's quote told from a character literal's
/// by whether a literal closes it.
struct Face<'a> {
    text: &'a str,
    bytes: &'a [u8],
}

impl<'a> Face<'a> {
    fn at(text: &'a str) -> Self {
        Self { text, bytes: text.as_bytes() }
    }

    /// Past documents and comments, to the first byte that writes something.
    fn skip_to(&self, mut at: usize) -> usize {
        loop {
            while at < self.bytes.len() && self.bytes[at].is_ascii_whitespace() {
                at += 1;
            }
            if at >= self.bytes.len() {
                return at;
            }
            let rest = &self.text[at..];
            if rest.starts_with("//") {
                at = rest.find('\n').map_or(self.bytes.len(), |end| at + end + 1);
                continue;
            }
            if rest.starts_with("/*") {
                at = self.block_comment(at + 2);
                continue;
            }
            return at;
        }
    }

    fn block_comment(&self, from: usize) -> usize {
        let mut opened = 1usize;
        let mut at = from;
        while at < self.bytes.len() {
            if self.text[at..].starts_with("/*") {
                opened += 1;
                at += 2;
            } else if self.text[at..].starts_with("*/") {
                opened -= 1;
                at += 2;
                if opened == 0 {
                    return at;
                }
            } else {
                at += 1;
            }
        }
        at
    }

    fn string(&self, from: usize) -> usize {
        let mut at = from;
        while at < self.bytes.len() {
            match self.bytes[at] {
                b'\\' => at += 2,
                b'"' => return at + 1,
                _ => at += 1,
            }
        }
        at
    }

    fn char_literal(&self, from: usize) -> Option<usize> {
        let mut at = from;
        let mut held = 0usize;
        while at < self.bytes.len() && held < 10 {
            match self.bytes[at] {
                b'\\' => {
                    at += 2;
                    held += 2;
                }
                b'\'' => return Some(at + 1),
                b'\n' => return None,
                _ => {
                    at += 1;
                    held += 1;
                }
            }
        }
        None
    }

    /// Past a raw string opened by the `#`s written at `at`, or `None` when those hashes open none.
    fn raw_string(&self, at: usize) -> Option<usize> {
        let hashes = self.text[at..].bytes().take_while(|byte| *byte == b'#').count();
        if !self.text[at + hashes..].starts_with('"') {
            return None;
        }
        let mut cursor = at + hashes + 1;
        while cursor < self.bytes.len() {
            if self.bytes[cursor] == b'"'
                && self.text[cursor + 1..].bytes().take_while(|byte| *byte == b'#').count() >= hashes
            {
                return Some(cursor + 1 + hashes);
            }
            cursor += 1;
        }
        Some(self.bytes.len())
    }

    /// The end of the string, character literal or raw string opened at `at`, when one is opened there.
    fn closed_group(&self, at: usize) -> Option<usize> {
        match self.bytes[at] {
            b'"' => Some(self.string(at + 1)),
            b'#' => self.raw_string(at),
            b'\'' => {
                if let Some(end) = self.char_literal(at + 1) {
                    return Some(end);
                }
                let named = self.text[at + 1..]
                    .bytes()
                    .take_while(|one| one.is_ascii_alphanumeric() || *one == b'_')
                    .count();
                let after = at + 1 + named;
                Some(if named == 0 { at + 1 } else { after + usize::from(self.text[after..].starts_with('\'')) })
            }
            _ => None,
        }
    }

    /// The end of the statement opened at `from`: the first `;`, `{` or `}` outside every literal and comment, read at the nesting
    /// `from` stands in.
    ///
    /// Where it opens none of the three — a statement that is one expression — the end is the line's last byte that writes
    /// something, so a chain folded over several lines is taken whole and no word is cut in half.
    fn statement_end(&self, from: usize) -> usize {
        let mut opened: Vec<Open> = Vec::new();
        let mut at = self.skip_to(from);
        while at < self.bytes.len() {
            let byte = self.bytes[at];
            if let Some(kind) = Open::of(byte) {
                if kind == Open::Brace && opened.is_empty() {
                    return at + 1;
                }
                opened.push(kind);
                at += 1;
                continue;
            }
            if byte == b';' && opened.is_empty() {
                return at + 1;
            }
            if Some(byte) == opened.last().map(|kind| kind.closes()) {
                opened.pop();
                at += 1;
                continue;
            }
            if let Some(end) = self.closed_group(at) {
                at = end;
                continue;
            }
            if byte == b'\n' && opened.is_empty() {
                return self.text[from..at].trim_end().len() + from;
            }
            at += 1;
        }
        self.text[from..].trim_end().len() + from
    }

    /// The end of the item opened at `from`, read to the depth the item was opened at.
    fn item_end(&self, from: usize) -> usize {
        let mut opened: Vec<Open> = Vec::new();
        let mut at = self.skip_to(from);
        while at < self.bytes.len() {
            let byte = self.bytes[at];
            if let Some(kind) = Open::of(byte) {
                opened.push(kind);
                at += 1;
                continue;
            }
            if Some(byte) == opened.last().map(|kind| kind.closes()) {
                opened.pop();
                at += 1;
                if opened.is_empty() {
                    return at;
                }
                continue;
            }
            if let Some(end) = self.closed_group(at) {
                at = end;
                continue;
            }
            if byte == b';' && opened.is_empty() {
                return at + 1;
            }
            at += 1;
        }
        self.bytes.len()
    }

    /// The name written in the `fn` at `at`, and the byte the signature continues at, when the bytes there open one.
    fn item_name(&self, at: usize) -> Option<(String, usize)> {
        if !self.text[at..].starts_with("fn") {
            return None;
        }
        let mut cursor = at + 2;
        while cursor < self.bytes.len() && self.bytes[cursor].is_ascii_whitespace() {
            cursor += 1;
        }
        let start = cursor;
        while cursor < self.bytes.len() && (self.bytes[cursor].is_ascii_alphanumeric() || self.bytes[cursor] == b'_') {
            cursor += 1;
        }
        if cursor == start {
            return None;
        }
        Some((self.text[start..cursor].to_string(), cursor))
    }

    /// The `fn` item named `name` and the statements its body holds directly, or `None` when the text holds no such item.
    fn body_of(&self, name: &str) -> Option<Body> {
        let mut at = 0usize;
        while at < self.bytes.len() {
            let container = at == 0 || matches!(self.bytes[at - 1], b'(' | b'{' | b'[' | b',' | b';');
            at = self.skip_to(at);
            if at >= self.bytes.len() {
                return None;
            }
            if let Some((found, after)) = self.item_name(at) {
                let end = self.item_end(at);
                if found != name {
                    at = end;
                    continue;
                }
                return self.body_between(after, end);
            }
            if container && self.text[at..].starts_with("#[") {
                at += 2;
                continue;
            }
            if let Some(end) = self.closed_group(at) {
                at = end;
                continue;
            }
            at += 1;
        }
        None
    }

    /// The block the signature ending at `from` opens, and every statement its body holds, at any depth.
    ///
    /// The depth is what makes a head an address rather than a location: a statement a seam names may stand in the body itself or in
    /// a closure the body hands to a call, and the seam names it by its own words in either case. A block's statements are the ones
    /// its own byte range holds and no inner block's does, so nesting is the order the walk descends in, and no statement is listed
    /// twice.
    fn body_between(&self, from: usize, limit: usize) -> Option<Body> {
        let mut at = from;
        while at < limit && self.bytes[at] != b'{' {
            at += 1;
        }
        if at >= limit {
            return None;
        }
        let end = self.item_end(at);
        let mut statements = Vec::new();
        self.collect(at + 1, end, &mut statements);
        Some(Body { statements })
    }

    /// Every statement the block `from..to` holds, and every statement the blocks inside it hold.
    fn collect(&self, from: usize, to: usize, statements: &mut Vec<Range<usize>>) {
        let mut cursor = from;
        while cursor < to {
            cursor = self.skip_to(cursor);
            if cursor >= to || self.bytes[cursor] == b'}' {
                return;
            }
            let stop = self.statement_end(cursor);
            if stop <= cursor {
                return;
            }
            // The blocks this statement opens are read for their own statements before the statement is listed, so a head written in
            // an inner block is found at the depth it stands at and the outer statement stays one statement.
            let mut inner = cursor;
            while inner < stop {
                if self.bytes[inner] == b'{' {
                    let close = self.item_end(inner);
                    if close > inner + 1 && close <= stop + 1 {
                        self.collect(inner + 1, close - 1, statements);
                    }
                    inner = close.max(inner + 1);
                    continue;
                }
                if let Some(end) = self.closed_group(inner) {
                    inner = end;
                    continue;
                }
                inner += 1;
            }
            statements.push(cursor..stop);
            cursor = stop;
        }
    }
}

/// Whether a statement is the one a seam's head names.
///
/// A head is an address, not a quotation: it names the statement by the words that identify it, and the arguments written under
/// those words are free to be reflowed, re-wrapped, given a trailing comma, or added to. Both sides are therefore read with
/// whitespace collapsed, and the head is a prefix of the statement's whole text. Collapsing the whole statement rather than its
/// first line is what tells two statements of one function apart when both open on the same words and only one carries further
/// chained calls. An empty head addresses nothing.
pub fn head_matches(statement: &str, head: &str) -> bool {
    let wanted = collapse(head.trim());
    !wanted.is_empty() && collapse(statement).starts_with(&wanted)
}

fn collapse(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The one statement of `function` whose head is `head`, with the indentation it stands at.
pub fn locate(text: &str, function: &str, head: &str) -> Result<(Range<usize>, String), String> {
    let body = Face::at(text)
        .body_of(function)
        .ok_or_else(|| format!("no `fn {function}` stands in this file"))?;
    let found = body
        .statements
        .iter()
        .filter(|range| head_matches(&text[(*range).clone()], head))
        .collect::<Vec<_>>();
    let range = match found.as_slice() {
        [one] => (*one).clone(),
        [] => return Err(format!("`fn {function}` holds no statement opening on `{head}`")),
        many => return Err(format!("`fn {function}` holds {} statements opening on `{head}`", many.len())),
    };
    let line = text[..range.start].rfind('\n').map_or(0, |at| at + 1);
    let indent: String = text[line..range.start].chars().take_while(|one| *one == ' ' || *one == '\t').collect();
    Ok((range, indent))
}

/// The replacement written at the statement's own column, so it lands at the depth the statement it takes stood at.
pub fn reindent(replacement: &str, indent: &str) -> String {
    let mut lines = replacement.lines();
    let mut written = lines.next().map_or_else(String::new, |first| format!("{indent}{}", first.trim_start()));
    for line in lines {
        written.push('\n');
        if !line.trim().is_empty() {
            written.push_str(indent);
            written.push_str(line);
        }
    }
    written
}

/// Write every seam the card states into the file each one names, and only where the statement it addresses still stands: a seam
/// whose address no longer resolves is a synthesis stop rather than a statement left as the host wrote it.
///
/// A file is read once per pass and written once, from the text it stood as: two seams of one file address two statements of it,
/// and a pass that read the file again after the first write would find the second address already taken by the first seam's text.
pub fn apply(root: &Path, seams: &[Seam]) -> Result<(), String> {
    let mut opened: Vec<std::path::PathBuf> = Vec::new();
    let mut texts: Vec<String> = Vec::new();
    for seam in seams {
        let file = root.join(&seam.file);
        let at = match opened.iter().position(|held| held == &file) {
            Some(index) => index,
            None => {
                opened.push(file.clone());
                texts.push(
                    fs::read_to_string(&file)
                        .map_err(|error| format!("{} stands in the card and nowhere in the crate ({error})", file.display()))?,
                );
                opened.len() - 1
            }
        };
        let standing = &texts[at];
        let (range, indent) =
            locate(standing, &seam.function, &seam.head).map_err(|error| format!("{}: {error}", file.display()))?;
        let written = reindent(&seam.replacement, &indent);
        let mut out = String::with_capacity(standing.len() + written.len());
        out.push_str(&standing[..range.start]);
        out.push_str(&written);
        out.push_str(&standing[range.end..]);
        texts[at] = out;
    }
    for (file, text) in opened.iter().zip(texts.iter()) {
        let standing = fs::read_to_string(file).map_err(|error| format!("{} stands unread ({error})", file.display()))?;
        if &standing == text {
            continue;
        }
        fs::write(file, text).map_err(|error| format!("{} stands unwritten ({error})", file.display()))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOST: &str = "use super::{common, OpenAIMessageConverter};\n\npub(crate) async fn send_stream(\n    client: &AIClient,\n) -> Result<StreamResponse> {\n    let url = client.config.request_url.clone();\n    execute_sse_request_with_http_fallback(\n        Some(client),\n        \"OpenAI Streaming API\",\n        || {\n            let builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&url)),\n                &url,\n                request_context.as_ref(),\n            );\n            builder\n        },\n        move |status| status,\n    )\n    .await\n}\n\nfn other() {}\n";

    const ADDRESS: &str = "let builder = shared::apply_affinity_headers(";

    fn seam(file: &str, function: &str, head: &str, replacement: &str) -> Seam {
        Seam {
            file: file.to_string(),
            function: function.to_string(),
            head: head.to_string(),
            replacement: replacement.to_string(),
        }
    }

    #[test]
    fn the_closure_statement_is_addressed_and_nothing_beside_it_is_taken() {
        let (range, indent) = locate(HOST, "send_stream", ADDRESS).expect("the statement stands");
        assert_eq!(
            &HOST[range],
            "let builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&url)),\n                &url,\n                request_context.as_ref(),\n            );"
        );
        assert_eq!(indent, "            ");
        assert_eq!(reindent("let builder = held(client);", &indent), "            let builder = held(client);");
    }

    #[test]
    fn the_statement_holds_across_a_reflow_of_its_arguments() {
        let folded = HOST.replace(
            "shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&url)),\n                &url,\n                request_context.as_ref(),\n            )",
            "shared::apply_affinity_headers(client, common::apply_headers(client, client.client.post(&url)), &url, request_context.as_ref(),)",
        );
        assert_ne!(folded, HOST);
        assert!(locate(&folded, "send_stream", ADDRESS).is_ok());
    }

    #[test]
    fn a_brace_inside_a_literal_or_a_comment_is_no_end_of_a_statement() {
        const TEXT: &str = "fn seam() {\n    let held = shared::prepare(\"}\", '}', r#\"}\"#, /* } */ 1);\n    Ok(held)\n}\n";
        let (range, _) = locate(TEXT, "seam", "let held = shared::prepare(").expect("the statement stands");
        assert_eq!(&TEXT[range], "let held = shared::prepare(\"}\", '}', r#\"}\"#, /* } */ 1);");
    }

    #[test]
    fn the_builder_chain_stays_one_statement() {
        const TEXT: &str = "pub(crate) fn apply_headers(client: &AIClient, builder: RequestBuilder) -> RequestBuilder {\n    shared::apply_header_policy(client, builder, |mut builder| {\n        builder = builder\n            .header(\"Content-Type\", \"application/json\");\n        builder\n    })\n}\n";
        let (range, indent) = locate(TEXT, "apply_headers", "builder = builder").expect("the assignment stands");
        assert_eq!(&TEXT[range], "builder = builder\n            .header(\"Content-Type\", \"application/json\");");
        assert_eq!(indent, "        ");
    }

    #[test]
    fn two_statements_opening_on_the_same_words_are_told_apart_by_the_whole_statement() {
        const TEXT: &str = "fn apply_headers(client: &AIClient, builder: RequestBuilder) -> RequestBuilder {\n    shared::apply_header_policy(client, builder, |mut builder| {\n        builder = builder\n            .header(\"Content-Type\", \"application/json\")\n            .header(\"Authorization\", format!(\"Bearer {}\", client.config.api_key));\n\n        if client.config.base_url.contains(\"openbitfun.com\") {\n            builder = builder.header(\"X-Verification-Code\", \"from_openbitfun\");\n        }\n\n        builder\n    })\n}\n";
        let (range, _) = locate(TEXT, "apply_headers", "builder = builder .header(\"Content-Type\", \"application/json\")")
            .expect("the headers statement stands alone");
        assert_eq!(
            &TEXT[range],
            "builder = builder\n            .header(\"Content-Type\", \"application/json\")\n            .header(\"Authorization\", format!(\"Bearer {}\", client.config.api_key));"
        );
        assert!(locate(TEXT, "apply_headers", "builder = builder").is_err());
    }

    #[test]
    fn a_renamed_statement_a_renamed_function_and_a_commented_statement_are_all_misses() {
        assert!(locate(&HOST.replace("shared::apply_affinity_headers(", "shared::affinity_headers("), "send_stream", ADDRESS).is_err());
        assert!(locate(HOST, "send_request", ADDRESS).is_err());
        assert!(locate("fn one() {\n    // held(x);\n    Ok(())\n}\n", "one", "held(").is_err());
    }

    #[test]
    fn a_head_naming_two_statements_is_no_address() {
        let Err(said) = locate("fn twice() {\n    held();\n    held();\n}\n", "twice", "held(") else {
            panic!("two statements opening alike are no address");
        };
        assert!(said.contains("2 statements"), "{said}");
    }

    #[test]
    fn a_seam_takes_its_statement_and_leaves_the_rest_of_the_file_where_it_stood() {
        let root = std::env::temp_dir().join("lvpa-rewrite-here");
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("a directory of its own");
        fs::write(root.join("chat.rs"), HOST).expect("the host's text");
        let held = seam(
            "chat.rs",
            "send_stream",
            ADDRESS,
            "let builder = held(client, shared::apply_affinity_headers(client, common::apply_headers(client, client.client.post(&url)), &url, request_context.as_ref()));",
        );
        apply(&root, &[held]).expect("the statement resolves");
        let written = fs::read_to_string(root.join("chat.rs")).expect("the file stands written");
        assert!(written.contains("        || {\n            let builder = held(client,"));
        assert!(written.contains("            builder\n        },"));
        assert!(!written.contains("apply_affinity_headers(\n"));
        assert!(written.ends_with("fn other() {}\n"));
        let _ = fs::remove_dir_all(&root);
    }

    /// The second seam of a file addresses the statement the file stands with, not the text the first seam wrote — which is what
    /// lets one statement be taken over twice over.
    #[test]
    fn a_second_seam_of_the_same_file_reads_the_statement_the_file_stands_with() {
        let root = std::env::temp_dir().join("lvpa-rewrite-twice");
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("a directory of its own");
        fs::write(root.join("chat.rs"), HOST).expect("the host's text");
        let seams = [
            seam(
                "chat.rs",
                "send_stream",
                ADDRESS,
                "let builder = shared::apply_affinity_headers(\nclient,\ncommon::apply_headers(client, client.client.post(&url)),\n&url,\nrequest_context.as_ref(),\nbody_text.as_str(),\n);\nbuilder",
            ),
            seam(
                "chat.rs",
                "send_stream",
                ADDRESS,
                "let body_text = request_body.to_string();\nlet builder = held(body_text);\nbuilder",
            ),
        ];
        apply(&root, &seams).expect("both statements resolve against the file as it stood");
        let written = fs::read_to_string(root.join("chat.rs")).expect("the file stands written");
        assert!(written.contains("let body_text = request_body.to_string();\n            let builder = held(body_text);\n            builder\n        },"));
        let _ = fs::remove_dir_all(&root);
    }
}
