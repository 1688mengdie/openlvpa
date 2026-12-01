use windows::core::{Result, RuntimeType};
use windows::Foundation::IAsyncOperation;

pub trait Join<T> {
    fn join(self) -> Result<T>;
}

impl<T: RuntimeType + 'static> Join<T> for IAsyncOperation<T> {
    fn join(self) -> Result<T> {
        self.get()
    }
}
