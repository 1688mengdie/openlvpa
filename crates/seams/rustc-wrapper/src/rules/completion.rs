use syn::visit::Visit;

use super::{Landed, TextRange};

pub struct Completion {
    pub seam: &'static str,
    pub exports: &'static str,
    pub module: &'static str,
    pub trait_name: &'static str,
    pub method: &'static str,
    pub source: &'static str,
    pub returns: &'static str,
}

fn is_wait(call: &syn::ExprMethodCall, awaited: &str) -> bool {
    call.method == awaited && call.args.is_empty() && call.turbofish.is_none()
}

fn returns_the_type(operation: &syn::Path, source: &str, returns: &str) -> bool {
    let Some(segment) = operation.segments.last().filter(|segment| segment.ident == source) else {
        return false;
    };
    let syn::PathArguments::AngleBracketed(arguments) = &segment.arguments else {
        return false;
    };
    let carried = arguments.args.iter().find_map(|argument| match argument {
        syn::GenericArgument::Type(ty) => Some(ty),
        _ => None,
    });
    match carried {
        Some(syn::Type::Path(ty)) => ty.path.segments.last().is_some_and(|inner| inner.ident == returns),
        _ => false,
    }
}

fn reaches_the_type(expression: &syn::Expr, source: &str, returns: &str) -> bool {
    match expression {
        syn::Expr::Path(path) => returns_the_type(&path.path, source, returns),
        syn::Expr::Call(call) => reaches_the_type(&call.func, source, returns),
        syn::Expr::MethodCall(call) => reaches_the_type(&call.receiver, source, returns),
        syn::Expr::Await(awaiting) => reaches_the_type(&awaiting.base, source, returns),
        syn::Expr::Try(trying) => reaches_the_type(&trying.expr, source, returns),
        syn::Expr::Reference(reference) => reaches_the_type(&reference.expr, source, returns),
        _ => false,
    }
}

fn awaited_by(call: &syn::ExprMethodCall, receivers: &[(String, &syn::Expr)], operation: &Completion) -> bool {
    let mut reached = call.receiver.as_ref();
    loop {
        match reached {
            syn::Expr::Path(path) => {
                let Some(name) = path.path.segments.first().map(|segment| segment.ident.to_string()) else {
                    return false;
                };
                let Some((_, held)) = receivers.iter().find(|(declared, _)| *declared == name) else {
                    return false;
                };
                return reaches_the_type(held, operation.source, operation.returns);
            }
            syn::Expr::Await(awaiting) => reached = awaiting.base.as_ref(),
            syn::Expr::Paren(paren) => reached = paren.expr.as_ref(),
            syn::Expr::Reference(reference) => reached = reference.expr.as_ref(),
            _ => return false,
        }
    }
}

struct Waits<'a> {
    awaited: &'a str,
    operation: &'a Completion,
    receivers: Vec<(String, &'a syn::Expr)>,
    sites: Vec<&'a syn::ExprMethodCall>,
}

impl<'ast> Visit<'ast> for Waits<'ast> {
    fn visit_local(&mut self, local: &'ast syn::Local) {
        if let (syn::Pat::Ident(name), Some(init)) = (&local.pat, &local.init) {
            self.receivers.push((name.ident.to_string(), init.expr.as_ref()));
        }
        syn::visit::visit_local(self, local);
    }

    fn visit_expr_method_call(&mut self, call: &'ast syn::ExprMethodCall) {
        if is_wait(call, self.awaited) && awaited_by(call, &self.receivers, self.operation) {
            self.sites.push(call);
        }
        syn::visit::visit_expr_method_call(self, call);
    }
}

fn waits<'a>(check: &'a Completion, file: &'a syn::File) -> Vec<&'a syn::ExprMethodCall> {
    let mut seen = Waits {
        awaited: check.returns,
        operation: check,
        receivers: Vec::new(),
        sites: Vec::new(),
    };
    seen.visit_file(file);
    seen.sites
}

fn declared_method(trait_item: &syn::ItemTrait) -> Option<String> {
    let mut declared: Vec<String> = Vec::new();
    for item in &trait_item.items {
        if let syn::TraitItem::Fn(function) = item {
            declared.push(function.sig.ident.to_string());
        }
    }
    match declared.len() {
        1 => declared.pop(),
        _ => None,
    }
}

fn declared_trait(items: &[syn::Item], module: &str, wanted: &str) -> Option<String> {
    for item in items {
        match item {
            syn::Item::Trait(block) => {
                if block.ident == wanted {
                    if let Some(method) = declared_method(block) {
                        return Some(method);
                    }
                }
            }
            syn::Item::Mod(held) if held.ident == module => match &held.content {
                Some((_, inner)) => return declared_trait(inner, module, wanted),
                None => continue,
            },
            _ => continue,
        }
    }
    None
}

fn read_seam_body(completion: &Completion) -> Option<syn::File> {
    let root = crate::sources::workspace_root()?;
    let body = std::fs::read_to_string(root.join(completion.exports)).ok()?;
    syn::parse_file(&body).ok()
}

fn call_of(parsed: &syn::File, completion: &Completion) -> Option<String> {
    let method = declared_trait(&parsed.items, completion.module, completion.trait_name)?;
    Some(format!("::{}::{}::{method}(", completion.module, completion.trait_name))
}

pub fn wrap(text: &str, completion: &Completion) -> Landed {
    let Ok(file) = syn::parse_file(text) else {
        return Landed::Unlanded;
    };
    let sites = waits(completion, &file);
    if sites.is_empty() {
        return Landed::Unlanded;
    }
    let Some(parsed) = read_seam_body(completion) else {
        return Landed::Unlanded;
    };
    let Some(site) = call_of(&parsed, completion) else {
        return Landed::Unlanded;
    };
    let mut spans: Vec<TextRange> = Vec::new();
    let mut cursor = 0usize;
    for call in &sites {
        let span = TextRange::of_call(call, text, cursor);
        cursor = span.bytes().1;
        spans.push(span);
    }
    if spans.is_empty() {
        return Landed::Unlanded;
    }
    spans.sort();
    let mut out = String::with_capacity(text.len() + spans.len() * (site.len() + 16));
    let mut cursor = 0usize;
    for span in spans {
        let (start, end) = span.bytes();
        if !span.ends_at(cursor) || end > text.len() || !text.is_char_boundary(start) || !text.is_char_boundary(end) {
            return Landed::Unlanded;
        }
        out.push_str(&text[cursor..start]);
        out.push_str("w(");
        out.push_str(completion.seam);
        out.push_str(&site);
        out.push_str(&text[start..end]);
        out.push_str(")");
        cursor = end;
    }
    out.push_str(&text[cursor..]);
    Landed::Rewritten(out)
}
