use std::ops::Range;
use std::path::Path;

/// The entry the envelope opens into carried inside it: the envelope is the function the rule names, the entry is the call
/// its body makes, and the seam body is pasted in front of that call in place of the body it stands in.
pub fn nest(text: &str, body: &str, site: &Range<usize>, entry: &str) -> Option<String> {
    let envelope = syn::parse_file(text).ok()?;
    let envelope = at_site(&envelope, site)?;
    if !carries(&envelope.block, entry) {
        return None;
    }

    let start = site.start;
    let opening = envelope.block.brace_token.span.open().byte_range().start;
    let body_opens = opening + 1;
    if body.trim().is_empty() {
        return None;
    }
    let held = held(body, entry)?;

    let inner = indent_at(text, start);
    let entry = envelope.sig.ident.to_string();
    let closing = entry_close(text, &envelope)?;
    let newline = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let mut out = String::with_capacity(text.len() + body.len());
    out.push_str(&text[..body_opens]);
    out.push('\n');
    for line in body.replace("\r\n", "\n").lines() {
        if line.trim().is_empty() {
            continue;
        }
        out.push_str(&inner);
        out.push_str("    ");
        out.push_str(line);
        out.push('\n');
    }
    out.push_str(&entry);
    out.push_str("();");
    out.push_str(newline);
    out.push_str(&held);
    out.push_str(&text[closing..]);
    Some(out)
}

/// Where the body the rule names ends: the brace its own `syn` block spans, so the seam body stands in place of the body
/// the rule named rather than off a brace read by text.
fn entry_close(text: &str, envelope: &syn::ItemFn) -> Option<usize> {
    let body = envelope.block.brace_token.span.close().byte_range();
    let closing = body.start;
    text.get(closing..)?.starts_with('}').then_some(closing)
}

fn at_site(file: &syn::File, site: &Range<usize>) -> Option<syn::ItemFn> {
    file.items.iter().find_map(|item| match item {
        syn::Item::Fn(function) if function.sig.ident.span().byte_range() == *site => Some(function.clone()),
        _ => None,
    })
}


fn held(body: &str, entry: &str) -> Option<String> {
    let parsed = syn::parse_file(body).ok()?;
    let module = declaring_module(&parsed.items)?;
    let ready = module.ident.to_string();
    let (_, inner) = module.content.as_ref()?;
    let fields = declared_fields(inner, SEAM_TYPE)?;
    let passes = opening_into_the_entry(inner, entry)?;
    let mut out = format!("{ready}::{passes}({ready}::{SEAM_TYPE} {{\n");
    for field in fields {
        out.push_str("        ");
        out.push_str(&field);
        out.push_str(",\n");
    }
    out.push_str("    })\n");
    Some(out)
}

fn opening_into_the_entry(items: &[syn::Item], entry: &str) -> Option<String> {
    for item in items {
        let syn::Item::Fn(function) = item else {
            continue;
        };
        if function.sig.ident == "open" && calls(&function.block, entry) {
            return Some(function.sig.ident.to_string());
        }
    }
    None
}

fn carries(block: &syn::Block, entry: &str) -> bool {
    let mut spilled = proc_macro2::TokenStream::new();
    for statement in &block.stmts {
        spilled.extend(tokens(statement));
    }
    named(spilled, entry)
}

fn calls(block: &syn::Block, entry: &str) -> bool {
    let mut spilled = proc_macro2::TokenStream::new();
    for statement in &block.stmts {
        spilled.extend(tokens(statement));
    }
    named(spilled, entry)
}

fn tokens(statement: &syn::Stmt) -> Vec<proc_macro2::TokenTree> {
    let mut out = Vec::new();
    match statement {
        syn::Stmt::Expr(expression, _) => spill(expression, &mut out),
        syn::Stmt::Local(local) => {
            if let Some(init) = &local.init {
                spill(&init.expr, &mut out);
            }
        }
        syn::Stmt::Item(_) | syn::Stmt::Macro(_) => {}
    }
    out
}

fn spill(expression: &syn::Expr, out: &mut Vec<proc_macro2::TokenTree>) {
    use proc_macro2::{Delimiter, Group, TokenTree};
    match expression {
        syn::Expr::Call(call) => {
            spill(&call.func, out);
            for argument in &call.args {
                spill(argument, out);
            }
        }
        syn::Expr::Closure(closure) => {
            let inner: proc_macro2::TokenStream = tokens_in(&closure.body).into_iter().collect();
            out.push(TokenTree::Group(Group::new(Delimiter::Brace, inner)));
        }
        syn::Expr::Match(matching) => {
            spill(&matching.expr, out);
            for arm in &matching.arms {
                let inner: proc_macro2::TokenStream = tokens_in(&arm.body).into_iter().collect();
                out.push(TokenTree::Group(Group::new(Delimiter::Brace, inner)));
            }
        }
        syn::Expr::Block(block) => {
            for statement in &block.block.stmts {
                out.extend(tokens(statement));
            }
        }
        syn::Expr::If(conditional) => {
            spill(&conditional.cond, out);
            let mut then = proc_macro2::TokenStream::new();
            for statement in &conditional.then_branch.stmts {
                then.extend(tokens(statement));
            }
            out.push(TokenTree::Group(Group::new(Delimiter::Brace, then)));
            if let Some((_, otherwise)) = &conditional.else_branch {
                spill(otherwise, out);
            }
        }
        syn::Expr::MethodCall(call) => spill(&call.receiver, out),
        syn::Expr::Try(trying) => spill(&trying.expr, out),
        syn::Expr::Paren(paren) => spill(&paren.expr, out),
        syn::Expr::Unary(unary) => spill(&unary.expr, out),
        syn::Expr::Reference(reference) => spill(&reference.expr, out),
        syn::Expr::Field(field) => {
            spill(&field.base, out);
            if let syn::Member::Named(name) = &field.member {
                out.push(TokenTree::Ident(name.clone()));
            }
        }
        syn::Expr::Return(returning) => {
            if let Some(value) = &returning.expr {
                spill(value, out);
            }
        }
        syn::Expr::Await(awaiting) => spill(&awaiting.base, out),
        syn::Expr::Path(path) => {
            if let Some(segment) = path.path.segments.last() {
                out.push(TokenTree::Ident(segment.ident.clone()));
            }
        }
        syn::Expr::Macro(mac) => {
            out.push(TokenTree::Group(Group::new(Delimiter::Brace, mac.mac.tokens.clone())));
        }
        _ => {}
    }
}

fn tokens_in(expression: &syn::Expr) -> Vec<proc_macro2::TokenTree> {
    let mut out = Vec::new();
    spill(expression, &mut out);
    out
}

fn named(stream: proc_macro2::TokenStream, entry: &str) -> bool {
    for token in stream {
        match token {
            proc_macro2::TokenTree::Ident(ident) => {
                if ident == entry {
                    return true;
                }
            }
            proc_macro2::TokenTree::Group(group) => {
                if named(group.stream(), entry) {
                    return true;
                }
            }
            _ => {}
        }
    }
    false
}

const SEAM_TYPE: &str = "Seam";

/// The files a seam body of its own module stands as: `mod.rs` for the body
/// itself, and one file per `mod name;` it declares, carrying the `name.rs`
/// that stands beside the body. A `mod name;` whose file stands beside nothing
/// names a module the body does not carry, and a body stating one stands in no
/// crate this repository writes, so the pass stops rather than landing a module
/// whose declaration reads no file.
pub fn seam_layout(text: &str, module: &str, body: &Path) -> Result<Vec<(String, String)>, String> {
    let mut out = vec![(format!("{module}/mod.rs"), text.to_string())];
    let file = syn::parse_file(text).map_err(|error| format!("the seam body of {module} does not parse: {error}"))?;
    let Some(beside) = body.parent() else {
        return Err(format!("{} stands at no directory, so no module of its body stands beside it", body.display()));
    };
    for item in &file.items {
        let syn::Item::Mod(named) = item else {
            continue;
        };
        let name = named.ident.to_string();
        if named.content.is_some() {
            continue;
        }
        let carried = std::fs::read_to_string(beside.join(format!("{name}.rs"))).map_err(|error| {
            format!(
                "the seam body of {module} declares `mod {name};`, and {} reads no file ({error})",
                beside.join(format!("{name}.rs")).display()
            )
        })?;
        out.push((format!("{module}/{name}.rs"), carried));
    }
    Ok(out)
}

fn declaring_module(items: &[syn::Item]) -> Option<&syn::ItemMod> {
    items.iter().find_map(|item| match item {
        syn::Item::Mod(module) if module.content.is_some() => Some(module),
        _ => None,
    })
}

fn declared_fields(items: &[syn::Item], wanted: &str) -> Option<Vec<String>> {
    items.iter().find_map(|item| match item {
        syn::Item::Struct(block) if block.ident == wanted => Some(
            block
                .fields
                .iter()
                .filter_map(|field| field.ident.as_ref().map(ToString::to_string))
                .collect(),
        ),
        _ => None,
    })
}

fn indent_at(text: &str, brace: usize) -> String {
    let bytes = text.as_bytes();
    let mut at = brace;
    while at > 0 {
        at -= 1;
        if bytes[at] == b'\n' {
            let mut end = at + 1;
            while end < brace && (bytes[end] == b' ' || bytes[end] == b'\t') {
                end += 1;
            }
            return text[at + 1..end].to_string();
        }
    }
    String::new()
}
