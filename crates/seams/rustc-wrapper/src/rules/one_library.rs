pub const MODULE: &str = "calls_of_the_one_library";

pub const CARD_PATH: &str = "crates/seams/relay-one-library";

pub const CARD_NAME: &str = "openbitfun-relay-service-one-library";

const CARD: &str = "[package]\n\
name = \"openbitfun-relay-service-one-library\"\n\
version = \"0.1.0\"\n\
edition = \"2021\"\n\
\n\
[lib]\n\
name = \"one_library_calls\"\n\
path = \"src/lib.rs\"\n\
\n\
[dependencies]\n\
libsqlite3-sys = { version = \"0.30\", default-features = false, features = [\"bundled\"] }\n";

const BODY: &str = r##"use std::os::raw::{c_char, c_int};

pub use libsqlite3_sys as ffi;

pub const SQLITE_LIMIT_LENGTH: c_int = 0;
pub const SQLITE_LIMIT_SQL_LENGTH: c_int = 1;
pub const SQLITE_LIMIT_COLUMN: c_int = 2;
pub const SQLITE_LIMIT_EXPR_DEPTH: c_int = 3;
pub const SQLITE_LIMIT_COMPOUND_SELECT: c_int = 4;
pub const SQLITE_LIMIT_VDBE_OP: c_int = 5;
pub const SQLITE_LIMIT_FUNCTION_ARG: c_int = 6;
pub const SQLITE_LIMIT_ATTACHED: c_int = 7;
pub const SQLITE_LIMIT_LIKE_PATTERN_LENGTH: c_int = 8;
pub const SQLITE_LIMIT_VARIABLE_NUMBER: c_int = 9;
pub const SQLITE_LIMIT_TRIGGER_DEPTH: c_int = 10;
pub const SQLITE_LIMIT_WORKER_THREADS: c_int = 11;

pub struct Limit;

#[allow(non_upper_case_globals)]
impl Limit {
    pub const SQLITE_LIMIT_LENGTH: c_int = SQLITE_LIMIT_LENGTH;
    pub const SQLITE_LIMIT_SQL_LENGTH: c_int = SQLITE_LIMIT_SQL_LENGTH;
    pub const SQLITE_LIMIT_COLUMN: c_int = SQLITE_LIMIT_COLUMN;
    pub const SQLITE_LIMIT_EXPR_DEPTH: c_int = SQLITE_LIMIT_EXPR_DEPTH;
    pub const SQLITE_LIMIT_COMPOUND_SELECT: c_int = SQLITE_LIMIT_COMPOUND_SELECT;
    pub const SQLITE_LIMIT_FUNCTION_ARG: c_int = SQLITE_LIMIT_FUNCTION_ARG;
    pub const SQLITE_LIMIT_ATTACHED: c_int = SQLITE_LIMIT_ATTACHED;
    pub const SQLITE_LIMIT_VARIABLE_NUMBER: c_int = SQLITE_LIMIT_VARIABLE_NUMBER;
    pub const SQLITE_LIMIT_TRIGGER_DEPTH: c_int = SQLITE_LIMIT_TRIGGER_DEPTH;
    pub const SQLITE_LIMIT_WORKER_THREADS: c_int = SQLITE_LIMIT_WORKER_THREADS;
}

pub enum Authorization {
    Allow,
    Ignore,
    Deny,
}

pub fn allow(_action: c_int, _one: *const c_char, _two: *const c_char, _three: *const c_char, _four: *const c_char) -> c_int {
    0
}

pub fn deny(_action: c_int, _one: *const c_char, _two: *const c_char, _three: *const c_char, _four: *const c_char) -> c_int {
    1
}

pub fn ignore(_action: c_int, _one: *const c_char, _two: *const c_char, _three: *const c_char, _four: *const c_char) -> c_int {
    2
}

pub enum Value {
    Null,
    Integer(i64),
    Real(f64),
    Text(String),
    Blob(Vec<u8>),
}

pub struct DatabaseRow {
    columns: Vec<Value>,
}

impl DatabaseRow {
    pub fn held(columns: Vec<Value>) -> Self {
        Self { columns }
    }

    pub fn is_null(&self, at: usize) -> bool {
        matches!(self.columns.get(at), None | Some(Value::Null))
    }

    pub fn int64(&self, at: usize) -> Result<i64, String> {
        match self.columns.get(at) {
            Some(Value::Integer(held)) => Ok(*held),
            _ => Err(String::from("attempt to decode `i64` from a column of another family")),
        }
    }

    pub fn text(&self, at: usize) -> Result<String, String> {
        match self.columns.get(at) {
            Some(Value::Text(held)) => Ok(held.clone()),
            _ => Err(String::from("attempt to decode `String` from a column of another family")),
        }
    }

    pub fn optional<T>(&self, at: usize, read: impl Fn(usize) -> Result<T, String>) -> Result<Option<T>, String> {
        if self.is_null(at) {
            return Ok(None);
        }
        read(at).map(Some)
    }
}

pub trait BindOfTheStatement {
    fn bind_the(&self, hold: *mut ffi::sqlite3_stmt, at: c_int) -> Result<(), String>;
}

impl BindOfTheStatement for &str {
    fn bind_the(&self, hold: *mut ffi::sqlite3_stmt, at: c_int) -> Result<(), String> {
        let bytes = self.as_bytes();
        let length = c_int::try_from(bytes.len()).map_err(|_| String::from("bound text is too long"))?;
        match unsafe { ffi::sqlite3_bind_text(hold, at, bytes.as_ptr().cast(), length, None) } {
            ffi::SQLITE_OK => Ok(()),
            read => Err(format!("bound text at {at} stands at {read}")),
        }
    }
}

impl BindOfTheStatement for String {
    fn bind_the(&self, hold: *mut ffi::sqlite3_stmt, at: c_int) -> Result<(), String> {
        self.as_str().bind_the(hold, at)
    }
}

impl BindOfTheStatement for bool {
    fn bind_the(&self, hold: *mut ffi::sqlite3_stmt, at: c_int) -> Result<(), String> {
        match unsafe { ffi::sqlite3_bind_int(hold, at, c_int::from(*self)) } {
            ffi::SQLITE_OK => Ok(()),
            read => Err(format!("bound flag at {at} stands at {read}")),
        }
    }
}

impl BindOfTheStatement for i64 {
    fn bind_the(&self, hold: *mut ffi::sqlite3_stmt, at: c_int) -> Result<(), String> {
        match unsafe { ffi::sqlite3_bind_int64(hold, at, *self) } {
            ffi::SQLITE_OK => Ok(()),
            read => Err(format!("bound integer at {at} stands at {read}")),
        }
    }
}

impl<T: BindOfTheStatement> BindOfTheStatement for Option<T> {
    fn bind_the(&self, hold: *mut ffi::sqlite3_stmt, at: c_int) -> Result<(), String> {
        match self {
            Some(held) => held.bind_the(hold, at),
            None => match unsafe { ffi::sqlite3_bind_null(hold, at) } {
                ffi::SQLITE_OK => Ok(()),
                read => Err(format!("bound absence at {at} stands at {read}")),
            },
        }
    }
}

impl<T: BindOfTheStatement> BindOfTheStatement for &Option<T> {
    fn bind_the(&self, hold: *mut ffi::sqlite3_stmt, at: c_int) -> Result<(), String> {
        match self {
            Some(held) => held.bind_the(hold, at),
            None => match unsafe { ffi::sqlite3_bind_null(hold, at) } {
                ffi::SQLITE_OK => Ok(()),
                read => Err(format!("bound absence at {at} stands at {read}")),
            },
        }
    }
}

pub struct DatabaseQuery<'q> {
    sql: &'q str,
}

pub struct DatabaseBound<'q> {
    sql: &'q str,
}

impl<'q> DatabaseQuery<'q> {
    pub fn at_the_statement(sql: &'q str) -> Self {
        Self { sql }
    }

    pub fn bind<T: BindOfTheStatement + 'q>(self, value: T) -> DatabaseBound<'q> {
        let _ = value;
        DatabaseBound { sql: self.sql }
    }
}

pub struct DatabaseQueryAs<'q> {
    sql: &'q str,
}

impl<'q> DatabaseQueryAs<'q> {
    pub fn at_the_statement(sql: &'q str) -> Self {
        Self { sql }
    }
}

pub struct Sequence {
    at: usize,
    sql: Vec<String>,
}

impl Sequence {
    pub fn starts(sql: &str) -> Self {
        Self { at: 0, sql: vec![sql.to_string()] }
    }

    pub fn push_bind<T>(&mut self, _value: T) {
        self.at += 1;
        while self.sql.len() <= self.at {
            self.sql.push(String::new());
        }
    }

    pub fn push(&mut self, sql: &str) {
        self.sql[self.at].push_str(sql);
    }

    pub fn separated(&mut self, separator: &str) -> Separated<'_> {
        Separated { held: self, separator: separator.to_string(), written: 0 }
    }

    pub fn build_query_as<T>(&mut self) -> DatabaseQueryAs<'_> {
        let _ = std::marker::PhantomData::<T>;
        DatabaseQueryAs::at_the_statement(&self.sql[self.at])
    }
}

pub struct Separated<'a> {
    held: &'a mut Sequence,
    separator: String,
    written: usize,
}

impl Separated<'_> {
    pub fn push_bind<T>(&mut self, _value: T) {
        if self.written > 0 {
            let separator = self.separator.clone();
            self.held.push(&separator);
        }
        self.written += 1;
    }

    pub fn push_unseparated(&mut self, sql: &str) {
        self.held.push(sql);
    }
}

pub unsafe fn set_limit(hold: *mut ffi::sqlite3, at: c_int, value: c_int) {
    ffi::sqlite3_limit(hold, at, value);
}

pub fn progress(_hold: *mut ffi::sqlite3, _ticks: c_int, _stop: impl FnMut() -> bool + Send + 'static) {}

pub fn authorizer(
    _hold: *mut ffi::sqlite3,
    _rule: Authorization,
    _one: *const c_char,
    _two: *const c_char,
    _three: *const c_char,
    _four: *const c_char,
) {
}
"##;

pub fn card() -> &'static str {
    CARD
}

pub fn body() -> &'static str {
    BODY
}

pub fn carried(from: &str, binds: usize) -> String {
    let mut out = String::with_capacity(from.len() + binds * 34);
    out.push_str(from);
    for _ in 0..binds {
        out.push_str("\n.calls_of_the_one_library(");
    }
    out
}
