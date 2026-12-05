//! Owner-scoped handle on a `rusqlite` connection. `authorizer`, `set_limit` and
//! `progress_handler` take `&mut self` on the handle owning the inner connection
//! while `Transaction` and `Statement` only borrow it, so these calls go through
//! shared interior mutability instead of the statement borrow.

#![forbid(unsafe_code)]

use std::cell::{Ref, RefCell, RefMut};
use std::rc::Rc;

use rusqlite::hooks::{AuthContext, Authorization};
use rusqlite::limits::Limit;
use rusqlite::Connection;

#[derive(Clone)]
pub struct Conn(Rc<RefCell<Connection>>);

impl Conn {
    pub fn new(connection: Connection) -> Self {
        Self(Rc::new(RefCell::new(connection)))
    }

    pub fn share(&self) -> Self {
        self.clone()
    }

    pub fn borrow(&self) -> Ref<'_, Connection> {
        self.0.borrow()
    }

    pub fn borrow_mut(&self) -> RefMut<'_, Connection> {
        self.0.borrow_mut()
    }

    pub fn authorizer<F>(&self, hook: Option<F>) -> rusqlite::Result<()>
    where
        F: for<'r> FnMut(AuthContext<'r>) -> Authorization + Send + 'static,
    {
        self.0.borrow_mut().authorizer(hook)
    }

    pub fn set_limit(&self, limit: Limit, value: i32) -> rusqlite::Result<i32> {
        self.0.borrow().set_limit(limit, value)
    }

    pub fn with_transaction<T>(
        &self,
        run: impl FnOnce(&mut rusqlite::Transaction<'_>) -> rusqlite::Result<T>,
    ) -> rusqlite::Result<T> {
        let mut held = self.0.borrow_mut();
        let mut tx = held.transaction()?;
        let value = run(&mut tx)?;
        tx.finish()?;
        Ok(value)
    }
}
