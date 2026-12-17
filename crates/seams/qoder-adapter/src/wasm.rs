#![allow(dead_code)]
#![allow(clippy::type_complexity, clippy::too_many_arguments)]

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use wasmi::{Caller, Engine, Linker, Memory, Module, Store, TypedFunc};

const EMBEDDED_WASM: &[u8] = include_bytes!("../resources/qoder_auth_wasm_bg.wasm");

pub const QODER_AUTH_WASM: &[u8] = EMBEDDED_WASM;

const JS_REF_BASE: u32 = 1024;

#[derive(Clone)]
enum JsValue {
    Undefined,
    Null,
    Bool(bool),
    Map(HashMap<String, String>),
    U8Array(U8ArrayData),
    Str(String),
    Function,
    Object,
}

#[derive(Clone)]
enum U8ArrayData {
    MemView { ptr: u32, len: u32 },
    HostBuf(Arc<Mutex<Vec<u8>>>),
}

#[derive(Default)]
struct RefTable {
    slots: Vec<Option<JsValue>>,
    free: Vec<u32>,
}

impl RefTable {
    fn new() -> Self {
        let mut slots = vec![None; JS_REF_BASE as usize];
        for value in [
            JsValue::Undefined,
            JsValue::Null,
            JsValue::Bool(true),
            JsValue::Bool(false),
        ] {
            slots.push(Some(value));
        }
        Self {
            slots,
            free: Vec::new(),
        }
    }

    fn alloc(&mut self, value: JsValue) -> u32 {
        if let Some(slot) = self.free.pop() {
            self.slots[slot as usize] = Some(value);
            return slot;
        }
        self.slots.push(Some(value));
        (self.slots.len() - 1) as u32
    }

    fn free(&mut self, reference: u32) {
        if reference < JS_REF_BASE {
            return;
        }
        if let Some(slot) = self.slots.get_mut(reference as usize) {
            *slot = None;
            self.free.push(reference);
        }
    }

    fn get(&self, reference: u32) -> Option<&JsValue> {
        self.slots
            .get(reference as usize)
            .and_then(|slot| slot.as_ref())
    }

    fn get_mut(&mut self, reference: u32) -> Option<&mut JsValue> {
        self.slots
            .get_mut(reference as usize)
            .and_then(|slot| slot.as_mut())
    }
}

struct QoderWasmHost {
    refs: RefTable,
    memory: Option<Memory>,
    stack_pointer: i32,
}

#[derive(Clone, Copy)]
pub(crate) struct QoderContextPtr(pub(crate) u32);

pub(crate) struct PreparedRequest {
    pub(crate) url: String,
    pub(crate) headers_json: String,
    pub(crate) body: Option<Vec<u8>>,
}

const _: () = {
    fn assert_send<T: Send>() {}
    fn _proof() {
        assert_send::<QoderWasm>();
    }
};

impl PreparedRequest {
    pub(crate) fn headers(&self) -> Option<Vec<(&'static str, String)>> {
        if self.headers_json.trim().is_empty() {
            return Some(Vec::new());
        }
        let map: HashMap<String, String> = serde_json::from_str(&self.headers_json).ok()?;
        Some(
            map.into_iter()
                .map(|(name, value)| (intern_header_name(name), value))
                .collect(),
        )
    }
}

fn intern_header_name(name: String) -> &'static str {
    use std::collections::HashSet;
    use std::sync::Mutex;
    use std::sync::OnceLock;
    static INTERNED: OnceLock<Mutex<HashSet<&'static str>>> = OnceLock::new();
    let mutex = INTERNED.get_or_init(|| Mutex::new(HashSet::new()));
    let mut set = mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(existing) = set.get(name.as_str()) {
        return existing;
    }
    let leaked: &'static str = Box::leak(name.into_boxed_str());
    set.insert(leaked);
    leaked
}

pub(crate) struct QoderWasm {
    store: Store<QoderWasmHost>,
    qodercontext_new: TypedFunc<(i32, i32, i32, i32, i32, i32, i32, i32, i32), ()>,
    qodercontext_free: TypedFunc<(i32, i32), ()>,
    qodercontext_prepare_request: TypedFunc<
        (
            i32,
            i32,
            i32,
            i32,
            i32,
            i32,
            i32,
            i32,
            i32,
            i32,
            i32,
            i32,
            i32,
            i32,
        ),
        (),
    >,
    qodercontext_prepare_infer_request:
        TypedFunc<(i32, i32, i32, i32, i32, i32, i32, i32, i32, i32), ()>,
    qodercontext_refresh_auth_fields: TypedFunc<(i32, i32, i32, i32), ()>,
    requestresult_free: TypedFunc<(i32, i32), ()>,
    requestresult_url: TypedFunc<(i32, i32), ()>,
    requestresult_body: TypedFunc<(i32, i32), ()>,
    requestresult_headers: TypedFunc<(i32,), i32>,
    requestresult_header_count: TypedFunc<(i32,), i32>,
    decrypt_server_response: TypedFunc<(i32, i32, i32), ()>,
    model_cache_decrypt: TypedFunc<(i32, i32, i32, i32, i32), ()>,
    generate_runtime_auth_fields: TypedFunc<(i32, i32, i32), ()>,
    add_to_stack_pointer: TypedFunc<(i32,), i32>,
    malloc: TypedFunc<(i32, i32), i32>,
    free_mem: TypedFunc<(i32, i32, i32), ()>,
    memory: Memory,
}

impl QoderWasm {
    pub(crate) fn instantiate() -> Option<Self> {
        let mut config = wasmi::Config::default();
        config.consume_fuel(true);
        let engine = Engine::new(&config);
        let host = QoderWasmHost {
            refs: RefTable::new(),
            memory: None,
            stack_pointer: STACK_POINTER_INITIAL,
        };
        let mut store = Store::new(&engine, host);
        store.add_fuel(2_000_000_000).ok()?;
        let module = Module::new(&engine, QODER_AUTH_WASM).ok()?;
        let mut linker = <Linker<QoderWasmHost>>::new(&engine);
        register_host_imports(&mut linker)?;
        let instance = linker
            .instantiate(&mut store, &module)
            .ok()
            .and_then(|instance| instance.start(&mut store).ok())?;

        let memory = instance.get_memory(&mut store, "memory")?;
        store.data_mut().memory = Some(memory);

        let qodercontext_new = instance
            .get_typed_func::<(i32, i32, i32, i32, i32, i32, i32, i32, i32), ()>(
                &mut store,
                "qodercontext_new",
            )
            .ok()?;
        let qodercontext_free = instance
            .get_typed_func::<(i32, i32), ()>(&mut store, "__wbg_qodercontext_free")
            .ok()?;
        let qodercontext_prepare_request = instance
            .get_typed_func::<(
                i32,
                i32,
                i32,
                i32,
                i32,
                i32,
                i32,
                i32,
                i32,
                i32,
                i32,
                i32,
                i32,
                i32,
            ), ()>(&mut store, "qodercontext_prepareRequest")
            .ok()?;
        let qodercontext_prepare_infer_request = instance
            .get_typed_func::<(i32, i32, i32, i32, i32, i32, i32, i32, i32, i32), ()>(
                &mut store,
                "qodercontext_prepareInferRequest",
            )
            .ok()?;
        let qodercontext_refresh_auth_fields = instance
            .get_typed_func::<(i32, i32, i32, i32), ()>(
                &mut store,
                "qodercontext_refreshAuthFields",
            )
            .ok()?;
        let requestresult_free = instance
            .get_typed_func::<(i32, i32), ()>(&mut store, "__wbg_requestresult_free")
            .ok()?;
        let requestresult_url = instance
            .get_typed_func::<(i32, i32), ()>(&mut store, "requestresult_url")
            .ok()?;
        let requestresult_body = instance
            .get_typed_func::<(i32, i32), ()>(&mut store, "requestresult_body")
            .ok()?;
        let requestresult_headers = instance
            .get_typed_func::<(i32,), i32>(&mut store, "requestresult_headers")
            .ok()?;
        let requestresult_header_count = instance
            .get_typed_func::<(i32,), i32>(&mut store, "requestresult_headerCount")
            .ok()?;
        let decrypt_server_response = instance
            .get_typed_func::<(i32, i32, i32), ()>(&mut store, "decrypt_server_response")
            .ok()?;
        let model_cache_decrypt = instance
            .get_typed_func::<(i32, i32, i32, i32, i32), ()>(&mut store, "model_cache_decrypt")
            .ok()?;
        let generate_runtime_auth_fields = instance
            .get_typed_func::<(i32, i32, i32), ()>(&mut store, "generate_runtime_auth_fields")
            .ok()?;
        let add_to_stack_pointer = instance
            .get_typed_func::<(i32,), i32>(&mut store, "__wbindgen_add_to_stack_pointer")
            .ok()?;
        let malloc = instance
            .get_typed_func::<(i32, i32), i32>(&mut store, "__wbindgen_export2")
            .ok()?;
        let free_mem = instance
            .get_typed_func::<(i32, i32, i32), ()>(&mut store, "__wbindgen_export4")
            .ok()?;
        Some(Self {
            store,
            qodercontext_new,
            qodercontext_free,
            qodercontext_prepare_request,
            qodercontext_prepare_infer_request,
            qodercontext_refresh_auth_fields,
            requestresult_free,
            requestresult_url,
            requestresult_body,
            requestresult_headers,
            requestresult_header_count,
            decrypt_server_response,
            model_cache_decrypt,
            generate_runtime_auth_fields,
            add_to_stack_pointer,
            malloc,
            free_mem,
            memory,
        })
    }

    fn alloc_stack(&mut self, bytes: i32) -> Option<i32> {
        self.add_to_stack_pointer
            .call(&mut self.store, (-bytes,))
            .ok()
    }

    fn free_stack(&mut self, bytes: i32) -> Option<()> {
        self.add_to_stack_pointer
            .call(&mut self.store, (bytes,))
            .ok()?;
        Some(())
    }

    fn write_string(&mut self, text: &str) -> Option<(i32, i32)> {
        let bytes = text.as_bytes();
        let len = bytes.len() as i32;
        let ptr = self.malloc.call(&mut self.store, (len, 1)).ok()?;
        self.memory
            .write(&mut self.store, ptr as usize, bytes)
            .ok()?;
        Some((ptr, len))
    }

    fn read_string(&mut self, ptr: i32, len: i32) -> Option<String> {
        if len < 0 {
            return None;
        }
        let mut buf = vec![0u8; len as usize];
        self.memory.read(&self.store, ptr as usize, &mut buf).ok()?;
        let text = String::from_utf8(buf).ok()?;
        self.free_mem.call(&mut self.store, (ptr, len, 1)).ok()?;
        Some(text)
    }

    fn read_string_result(&mut self, ptr: i32, len: i32, err: i32, is_err: i32) -> Option<String> {
        if is_err != 0 {
            let _ = self.read_js_error(err);
            return None;
        }
        self.read_string(ptr, len)
    }

    fn read_js_error(&mut self, reference: i32) -> Option<String> {
        let reference = reference as u32;
        let value = self.store.data().refs.get(reference).cloned()?;
        let text = match value {
            JsValue::Str(text) => text,
            _ => "qoder wasm js error".to_string(),
        };
        self.store.data_mut().refs.free(reference);
        Some(text)
    }

    pub(crate) fn fuel_now(&self) -> Option<u64> {
        self.store.fuel_consumed()
    }

    fn read_stack_i32(&mut self, base: usize, offset: usize) -> Option<i32> {
        let mut buf = [0u8; 4];
        self.memory
            .read(&self.store, base + offset, &mut buf)
            .ok()?;
        Some(i32::from_le_bytes(buf))
    }

    pub(crate) fn context_new(
        &mut self,
        machine_id: &str,
        cosy_version: &str,
        user_info_json: &str,
        client_metadata_json: &str,
    ) -> Option<QoderContextPtr> {
        let (a_ptr, a_len) = self.write_string(machine_id)?;
        let (b_ptr, b_len) = self.write_string(cosy_version)?;
        let (c_ptr, c_len) = self.write_string(user_info_json)?;
        let (d_ptr, d_len) = self.write_string(client_metadata_json)?;

        let stack = self.alloc_stack(16)?;
        let fuel_before = self.store.fuel_consumed().unwrap_or(0);
        if let Err(trap) = self.qodercontext_new.call(
            &mut self.store,
            (
                stack, a_ptr, a_len, b_ptr, b_len, c_ptr, c_len, d_ptr, d_len,
            ),
        ) {
            let spent = self
                .store
                .fuel_consumed()
                .unwrap_or(fuel_before)
                .saturating_sub(fuel_before);
            eprintln!(
                "qoder wasm qodercontext_new trapped: {trap} (fuel spent by this call: {spent})"
            );
            return None;
        }
        let ptr = self.read_stack_i32(stack as usize, 0)?;
        let err = self.read_stack_i32(stack as usize, 4)?;
        let is_err = self.read_stack_i32(stack as usize, 8)?;
        self.free_stack(16)?;
        if is_err != 0 {
            let _ = self.read_js_error(err);
            return None;
        }
        Some(QoderContextPtr(ptr as u32))
    }

    pub(crate) fn prepare_request(
        &mut self,
        ctx: QoderContextPtr,
        endpoint: &str,
        path: &str,
        method: &str,
        auth_mode: &str,
        body: Option<&str>,
        headers: Option<&str>,
    ) -> Option<PreparedRequest> {
        let (e_ptr, e_len) = self.write_string(endpoint)?;
        let (p_ptr, p_len) = self.write_string(path)?;
        let (m_ptr, m_len) = self.write_string(method)?;
        let (a_ptr, a_len) = self.write_string(auth_mode)?;
        let (b_ptr, b_len) = match body {
            Some(text) => self.write_string(text)?,
            None => (0, 0),
        };
        let (h_ptr, h_len) = match headers {
            Some(text) => self.write_string(text)?,
            None => (0, 0),
        };

        let stack = self.alloc_stack(16)?;
        self.qodercontext_prepare_request
            .call(
                &mut self.store,
                (
                    stack,
                    ctx.0 as i32,
                    e_ptr,
                    e_len,
                    p_ptr,
                    p_len,
                    m_ptr,
                    m_len,
                    a_ptr,
                    a_len,
                    b_ptr,
                    b_len,
                    h_ptr,
                    h_len,
                ),
            )
            .ok()?;
        let ptr = self.read_stack_i32(stack as usize, 0)?;
        let err = self.read_stack_i32(stack as usize, 4)?;
        let is_err = self.read_stack_i32(stack as usize, 8)?;
        self.free_stack(16)?;
        if is_err != 0 {
            let _ = self.read_js_error(err);
            return None;
        }
        self.read_request_result(ptr as u32)
    }

    pub(crate) fn prepare_infer_request(
        &mut self,
        ctx: QoderContextPtr,
        endpoint: &str,
        path_or_body: &str,
        body: Option<&str>,
        headers: Option<&str>,
    ) -> Option<PreparedRequest> {
        let (e_ptr, e_len) = self.write_string(endpoint)?;
        let (p_ptr, p_len) = self.write_string(path_or_body)?;
        let (b_ptr, b_len) = match body {
            Some(text) => self.write_string(text)?,
            None => (0, 0),
        };
        let (h_ptr, h_len) = match headers {
            Some(text) => self.write_string(text)?,
            None => (0, 0),
        };

        let stack = self.alloc_stack(16)?;
        self.qodercontext_prepare_infer_request
            .call(
                &mut self.store,
                (
                    stack,
                    ctx.0 as i32,
                    e_ptr,
                    e_len,
                    p_ptr,
                    p_len,
                    b_ptr,
                    b_len,
                    h_ptr,
                    h_len,
                ),
            )
            .ok()?;
        let ptr = self.read_stack_i32(stack as usize, 0)?;
        let err = self.read_stack_i32(stack as usize, 4)?;
        let is_err = self.read_stack_i32(stack as usize, 8)?;
        self.free_stack(16)?;
        if is_err != 0 {
            let _ = self.read_js_error(err);
            return None;
        }
        self.read_request_result(ptr as u32)
    }

    fn read_request_result(&mut self, ptr: u32) -> Option<PreparedRequest> {
        let stack = self.alloc_stack(16)?;
        self.requestresult_url
            .call(&mut self.store, (stack, ptr as i32))
            .ok()?;
        let url_ptr = self.read_stack_i32(stack as usize, 0)?;
        let url_len = self.read_stack_i32(stack as usize, 4)?;
        let url = self.read_string(url_ptr, url_len)?;
        self.free_stack(16)?;

        let stack = self.alloc_stack(16)?;
        self.requestresult_body
            .call(&mut self.store, (stack, ptr as i32))
            .ok()?;
        let body_ptr = self.read_stack_i32(stack as usize, 0)?;
        let body_len = self.read_stack_i32(stack as usize, 4)?;
        let body = if body_ptr != 0 && body_len >= 0 {
            let mut bytes = vec![0u8; body_len as usize];
            self.memory
                .read(&self.store, body_ptr as usize, &mut bytes)
                .ok()?;
            self.free_mem
                .call(&mut self.store, (body_ptr, body_len, 1))
                .ok()?;
            Some(bytes)
        } else {
            None
        };
        self.free_stack(16)?;

        let headers_ref = self
            .requestresult_headers
            .call(&mut self.store, (ptr as i32,))
            .ok()?;
        let headers_json = if headers_ref != 0 {
            let value = self.store.data().refs.get(headers_ref as u32).cloned();
            self.store.data_mut().refs.free(headers_ref as u32);
            match value {
                Some(JsValue::Str(text)) => text,
                Some(JsValue::Map(map)) => serde_json::to_string(&map).unwrap_or_default(),
                _ => String::new(),
            }
        } else {
            String::new()
        };

        self.requestresult_free
            .call(&mut self.store, (ptr as i32, 0))
            .ok()?;

        Some(PreparedRequest {
            url,
            headers_json,
            body,
        })
    }

    pub(crate) fn decrypt_server_response(&mut self, ciphertext: &str) -> Option<String> {
        let (c_ptr, c_len) = self.write_string(ciphertext)?;
        let stack = self.alloc_stack(16)?;
        self.decrypt_server_response
            .call(&mut self.store, (stack, c_ptr, c_len))
            .ok()?;
        let ptr = self.read_stack_i32(stack as usize, 0)?;
        let len = self.read_stack_i32(stack as usize, 4)?;
        let err = self.read_stack_i32(stack as usize, 8)?;
        let is_err = self.read_stack_i32(stack as usize, 12)?;
        self.free_stack(16)?;
        self.read_string_result(ptr, len, err, is_err)
    }

    pub(crate) fn model_cache_decrypt(&mut self, ciphertext: &str, key: &str) -> Option<String> {
        let (c_ptr, c_len) = self.write_string(ciphertext)?;
        let (k_ptr, k_len) = self.write_string(key)?;
        let stack = self.alloc_stack(16)?;
        self.model_cache_decrypt
            .call(&mut self.store, (stack, c_ptr, c_len, k_ptr, k_len))
            .ok()?;
        let ptr = self.read_stack_i32(stack as usize, 0)?;
        let len = self.read_stack_i32(stack as usize, 4)?;
        let err = self.read_stack_i32(stack as usize, 8)?;
        let is_err = self.read_stack_i32(stack as usize, 12)?;
        self.free_stack(16)?;
        self.read_string_result(ptr, len, err, is_err)
    }

    pub(crate) fn generate_runtime_auth_fields(&mut self, user_json: &str) -> Option<String> {
        let (u_ptr, u_len) = self.write_string(user_json)?;
        let stack = self.alloc_stack(16)?;
        self.generate_runtime_auth_fields
            .call(&mut self.store, (stack, u_ptr, u_len))
            .ok()?;
        let ptr = self.read_stack_i32(stack as usize, 0)?;
        let len = self.read_stack_i32(stack as usize, 4)?;
        let err = self.read_stack_i32(stack as usize, 8)?;
        let is_err = self.read_stack_i32(stack as usize, 12)?;
        self.free_stack(16)?;
        self.read_string_result(ptr, len, err, is_err)
    }

    pub(crate) fn refresh_auth_fields(&mut self, ctx: QoderContextPtr, uid: &str) -> Option<()> {
        let (u_ptr, u_len) = self.write_string(uid)?;
        let stack = self.alloc_stack(16)?;
        self.qodercontext_refresh_auth_fields
            .call(&mut self.store, (stack, ctx.0 as i32, u_ptr, u_len))
            .ok()?;
        let err = self.read_stack_i32(stack as usize, 0)?;
        let is_err = self.read_stack_i32(stack as usize, 4)?;
        self.free_stack(16)?;
        if is_err != 0 {
            let _ = self.read_js_error(err);
            return None;
        }
        Some(())
    }
}

fn register_host_imports(linker: &mut Linker<QoderWasmHost>) -> Option<()> {
    for (_, installer) in installers() {
        installer(linker)?;
    }
    Some(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RegisteredHost {
    pub field: String,
    pub params: Vec<String>,
    pub results: Vec<String>,
}

fn registered_type(linker: &Linker<QoderWasmHost>) -> Option<(Vec<String>, Vec<String>)> {
    let rendered = format!("{linker:?}");
    let definitions = &rendered[rendered.find("definitions: {")?..];
    let params_marker = "params: [";
    let params_at = definitions.find(params_marker)? + params_marker.len();
    let params_end = params_at + definitions[params_at..].find(']')?;
    let results_marker = "results: [";
    let results_at =
        definitions[params_end..].find(results_marker)? + params_end + results_marker.len();
    let results_end = results_at + definitions[results_at..].find(']')?;

    let read = |text: &str| -> Option<Vec<String>> {
        text.split(',')
            .map(str::trim)
            .filter(|piece| !piece.is_empty())
            .map(|piece| {
                Some(
                    match piece {
                        "I32" => "i32",
                        "I64" => "i64",
                        "F32" => "f32",
                        "F64" => "f64",
                        "FuncRef" => "funcref",
                        "ExternRef" => "externref",
                        _ => return None,
                    }
                    .to_string(),
                )
            })
            .collect()
    };
    Some((
        read(&definitions[params_at..params_end])?,
        read(&definitions[results_at..results_end])?,
    ))
}

pub const REGISTERED_HOST_FIELDS: &[&str] = &[
    "__wbindgen_object_drop_ref",
    "__wbindgen_object_clone_ref",
    "__wbg___wbindgen_is_object_40c5a80572e8f9d3",
    "__wbg___wbindgen_is_string_b29b5c5a8065ba1a",
    "__wbg___wbindgen_is_function_49868bde5eb1e745",
    "__wbg___wbindgen_is_undefined_c0cca72b82b86f4d",
    "__wbg_static_accessor_GLOBAL_THIS_a1248013d790bf5f",
    "__wbg_static_accessor_SELF_24f78b6d23f286ea",
    "__wbg_static_accessor_GLOBAL_f2e0f995a21329ff",
    "__wbg_static_accessor_WINDOW_59fd959c540fe405",
    "__wbg_crypto_38df2bab126b63dc",
    "__wbg_process_44c7a14e11e9f69e",
    "__wbg_versions_276b2795b1c6a219",
    "__wbg_node_84ea875411254db1",
    "__wbg_msCrypto_bd5a034af96bcba6",
    "__wbg_require_b4edbdcf3e2a1ef0",
    "__wbg_now_88621c9c9a4f3ffc",
    "__wbg_new_99cabae501c0a8a0",
    "__wbg_set_08463b1df38a7e29",
    "__wbg_new_with_length_9cedd08484b73942",
    "__wbg_length_0c32cb8543c8e4c8",
    "__wbg_subarray_0f98d3fb634508ad",
    "__wbg_prototypesetcall_3e05eb9545565046",
    "__wbg_getRandomValues_d49329ff89a07af1",
    "__wbg_getRandomValues_c44a50d8cfdaebeb",
    "__wbg_randomFillSync_6c25eac9869eb53c",
    "__wbg_call_d578befcc3145dee",
    "__wbg_Error_2e59b1b37a9a34c3",
    "__wbg___wbindgen_throw_81fc77679af83bc6",
    "__wbindgen_cast_0000000000000001",
    "__wbindgen_cast_0000000000000002",
    "__wbindgen_add_to_stack_pointer",
];

pub fn registered_hosts() -> Option<Vec<RegisteredHost>> {
    let mut hosts = Vec::new();
    for field in REGISTERED_HOST_FIELDS {
        let engine = Engine::default();
        let mut linker = <Linker<QoderWasmHost>>::new(&engine);
        installer_for(field)?(&mut linker)?;
        let (params, results) = registered_type(&linker)?;
        hosts.push(RegisteredHost {
            field: (*field).to_string(),
            params,
            results,
        });
    }
    Some(hosts)
}

type Installer = fn(&mut Linker<QoderWasmHost>) -> Option<()>;

fn reg<Params, Args>(
    linker: &mut Linker<QoderWasmHost>,
    field: &str,
    func: impl wasmi::IntoFunc<QoderWasmHost, Params, Args>,
) -> Option<()> {
    linker.func_wrap(WASM_BINDGEN_JS, field, func).ok()?;
    Some(())
}

const WASM_BINDGEN_JS: &str = "./qoder_auth_wasm_bg.js";

thread_local! {
    static PROBE_COUNTS: std::cell::RefCell<std::collections::BTreeMap<&'static str, u64>> =
        const { std::cell::RefCell::new(std::collections::BTreeMap::new()) };
}

fn tally(name: &'static str) {
    PROBE_COUNTS.with(|counts| {
        *counts.borrow_mut().entry(name).or_insert(0) += 1;
    });
}

pub fn probe_counts() -> std::collections::BTreeMap<&'static str, u64> {
    PROBE_COUNTS.with(|counts| counts.borrow().clone())
}

pub fn probe_reset() {
    PROBE_COUNTS.with(|counts| counts.borrow_mut().clear());
}

static PROBE_VIEW_LENGTH: std::sync::Mutex<Option<i32>> = std::sync::Mutex::new(None);

pub fn set_probe_view_length(answer: i32) {
    if let Ok(mut slot) = PROBE_VIEW_LENGTH.lock() {
        *slot = Some(answer);
    }
}

pub fn clear_probe_view_length() {
    if let Ok(mut slot) = PROBE_VIEW_LENGTH.lock() {
        *slot = None;
    }
}

fn probe_view_length() -> Option<i32> {
    PROBE_VIEW_LENGTH.lock().ok().and_then(|slot| *slot)
}

fn installers() -> &'static [(&'static str, Installer)] {
    &[
        ("__wbindgen_object_drop_ref", |linker| {
            reg(
                linker,
                "__wbindgen_object_drop_ref",
                |mut caller: Caller<'_, QoderWasmHost>, reference: i32| {
                    tally("drop_ref");
                    caller.data_mut().refs.free(reference as u32);
                },
            )
        }),
        ("__wbindgen_object_clone_ref", |linker| {
            reg(
                linker,
                "__wbindgen_object_clone_ref",
                |mut caller: Caller<'_, QoderWasmHost>, reference: i32| -> i32 {
                    tally("clone_ref");
                    let value = caller.data().refs.get(reference as u32).cloned();
                    let value = value.unwrap_or(JsValue::Undefined);
                    caller.data_mut().refs.alloc(value) as i32
                },
            )
        }),
        ("__wbg___wbindgen_is_string_b29b5c5a8065ba1a", |linker| {
            reg(
                linker,
                "__wbg___wbindgen_is_string_b29b5c5a8065ba1a",
                |caller: Caller<'_, QoderWasmHost>, reference: i32| -> i32 {
                    tally("is_string");
                    matches!(
                        caller.data().refs.get(reference as u32),
                        Some(JsValue::Str(_))
                    ) as i32
                },
            )
        }),
        ("__wbg___wbindgen_is_object_40c5a80572e8f9d3", |linker| {
            reg(
                linker,
                "__wbg___wbindgen_is_object_40c5a80572e8f9d3",
                |caller: Caller<'_, QoderWasmHost>, reference: i32| -> i32 {
                    matches!(
                        caller.data().refs.get(reference as u32),
                        Some(JsValue::Object) | Some(JsValue::Map(_)) | Some(JsValue::U8Array(_))
                    ) as i32
                },
            )
        }),
        ("__wbg___wbindgen_is_function_49868bde5eb1e745", |linker| {
            reg(
                linker,
                "__wbg___wbindgen_is_function_49868bde5eb1e745",
                |caller: Caller<'_, QoderWasmHost>, reference: i32| -> i32 {
                    matches!(
                        caller.data().refs.get(reference as u32),
                        Some(JsValue::Function)
                    ) as i32
                },
            )
        }),
        ("__wbg___wbindgen_is_undefined_c0cca72b82b86f4d", |linker| {
            reg(
                linker,
                "__wbg___wbindgen_is_undefined_c0cca72b82b86f4d",
                |caller: Caller<'_, QoderWasmHost>, reference: i32| -> i32 {
                    matches!(
                        caller.data().refs.get(reference as u32),
                        Some(JsValue::Undefined)
                    ) as i32
                },
            )
        }),
        (
            "__wbg_static_accessor_GLOBAL_THIS_a1248013d790bf5f",
            |linker| {
                reg(
                    linker,
                    "__wbg_static_accessor_GLOBAL_THIS_a1248013d790bf5f",
                    |mut caller: Caller<'_, QoderWasmHost>| -> i32 {
                        caller.data_mut().refs.alloc(JsValue::Object) as i32
                    },
                )
            },
        ),
        ("__wbg_static_accessor_SELF_24f78b6d23f286ea", |linker| {
            reg(
                linker,
                "__wbg_static_accessor_SELF_24f78b6d23f286ea",
                |mut caller: Caller<'_, QoderWasmHost>| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Object) as i32
                },
            )
        }),
        ("__wbg_static_accessor_GLOBAL_f2e0f995a21329ff", |linker| {
            reg(
                linker,
                "__wbg_static_accessor_GLOBAL_f2e0f995a21329ff",
                |mut caller: Caller<'_, QoderWasmHost>| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Object) as i32
                },
            )
        }),
        ("__wbg_static_accessor_WINDOW_59fd959c540fe405", |linker| {
            reg(
                linker,
                "__wbg_static_accessor_WINDOW_59fd959c540fe405",
                |mut caller: Caller<'_, QoderWasmHost>| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Object) as i32
                },
            )
        }),
        ("__wbg_crypto_38df2bab126b63dc", |linker| {
            reg(
                linker,
                "__wbg_crypto_38df2bab126b63dc",
                |mut caller: Caller<'_, QoderWasmHost>, _reference: i32| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Object) as i32
                },
            )
        }),
        ("__wbg_process_44c7a14e11e9f69e", |linker| {
            reg(
                linker,
                "__wbg_process_44c7a14e11e9f69e",
                |mut caller: Caller<'_, QoderWasmHost>, _reference: i32| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Object) as i32
                },
            )
        }),
        ("__wbg_versions_276b2795b1c6a219", |linker| {
            reg(
                linker,
                "__wbg_versions_276b2795b1c6a219",
                |mut caller: Caller<'_, QoderWasmHost>, _reference: i32| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Object) as i32
                },
            )
        }),
        ("__wbg_node_84ea875411254db1", |linker| {
            reg(
                linker,
                "__wbg_node_84ea875411254db1",
                |mut caller: Caller<'_, QoderWasmHost>, _reference: i32| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Object) as i32
                },
            )
        }),
        ("__wbg_msCrypto_bd5a034af96bcba6", |linker| {
            reg(
                linker,
                "__wbg_msCrypto_bd5a034af96bcba6",
                |mut caller: Caller<'_, QoderWasmHost>, _reference: i32| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Object) as i32
                },
            )
        }),
        ("__wbg_require_b4edbdcf3e2a1ef0", |linker| {
            reg(
                linker,
                "__wbg_require_b4edbdcf3e2a1ef0",
                |mut caller: Caller<'_, QoderWasmHost>| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Undefined) as i32
                },
            )
        }),
        ("__wbg_now_88621c9c9a4f3ffc", |linker| {
            reg(
                linker,
                "__wbg_now_88621c9c9a4f3ffc",
                |_caller: Caller<'_, QoderWasmHost>| -> wasmi::core::F64 {
                    let now = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|duration| duration.as_millis() as f64)
                        .unwrap_or(0.0);
                    wasmi::core::F64::from(now)
                },
            )
        }),
        ("__wbg_new_99cabae501c0a8a0", |linker| {
            reg(
                linker,
                "__wbg_new_99cabae501c0a8a0",
                |mut caller: Caller<'_, QoderWasmHost>| -> i32 {
                    caller.data_mut().refs.alloc(JsValue::Map(HashMap::new())) as i32
                },
            )
        }),
        ("__wbg_set_08463b1df38a7e29", |linker| {
            reg(
                linker,
                "__wbg_set_08463b1df38a7e29",
                |mut caller: Caller<'_, QoderWasmHost>,
                 map_ref: i32,
                 key_ref: i32,
                 value_ref: i32|
                 -> i32 {
                    let key = caller.js_string(key_ref);
                    let value = caller.js_string(value_ref);
                    let new_map = match caller.data_mut().refs.get_mut(map_ref as u32) {
                        Some(JsValue::Map(map)) => {
                            map.insert(key.clone(), value.clone());
                            JsValue::Map(map.clone())
                        }
                        _ => {
                            let mut map = HashMap::new();
                            map.insert(key, value);
                            JsValue::Map(map)
                        }
                    };
                    caller.data_mut().refs.alloc(new_map) as i32
                },
            )
        }),
        ("__wbg_new_with_length_9cedd08484b73942", |linker| {
            reg(
                linker,
                "__wbg_new_with_length_9cedd08484b73942",
                |mut caller: Caller<'_, QoderWasmHost>, len: i32| -> i32 {
                    tally("new_with_length");
                    caller
                        .data_mut()
                        .refs
                        .alloc(JsValue::U8Array(U8ArrayData::HostBuf(Arc::new(
                            Mutex::new(vec![0u8; len.max(0) as usize]),
                        )))) as i32
                },
            )
        }),
        ("__wbg_length_0c32cb8543c8e4c8", |linker| {
            reg(
                linker,
                "__wbg_length_0c32cb8543c8e4c8",
                |caller: Caller<'_, QoderWasmHost>, reference: i32| -> i32 {
                    tally("length");
                    if let Some(pinned) = probe_view_length() {
                        return pinned;
                    }
                    match caller.data().refs.get(reference as u32) {
                        Some(JsValue::U8Array(U8ArrayData::MemView { len, .. })) => *len as i32,
                        Some(JsValue::U8Array(U8ArrayData::HostBuf(buffer))) => {
                            buffer.lock().map(|data| data.len() as i32).unwrap_or(0)
                        }
                        Some(JsValue::Str(text)) => text.len() as i32,
                        _ => {
                            tally("length_unresolved");
                            0
                        }
                    }
                },
            )
        }),
        ("__wbg_subarray_0f98d3fb634508ad", |linker| {
            reg(
                linker,
                "__wbg_subarray_0f98d3fb634508ad",
                |mut caller: Caller<'_, QoderWasmHost>,
                 reference: i32,
                 begin: i32,
                 end: i32|
                 -> i32 {
                    let begin_u = begin as u32;
                    let len = (end - begin).max(0) as u32;
                    let value = match caller.data().refs.get(reference as u32) {
                        Some(JsValue::U8Array(U8ArrayData::HostBuf(buffer))) => {
                            let slice = {
                                let data = buffer
                                    .lock()
                                    .unwrap_or_else(|poisoned| poisoned.into_inner());
                                let b = (begin as usize).min(data.len());
                                let e = (end as usize).min(data.len());
                                data[b..e].to_vec()
                            };
                            JsValue::U8Array(U8ArrayData::HostBuf(Arc::new(Mutex::new(slice))))
                        }
                        Some(JsValue::U8Array(U8ArrayData::MemView { ptr, .. })) => {
                            JsValue::U8Array(U8ArrayData::MemView {
                                ptr: ptr.saturating_add(begin_u),
                                len,
                            })
                        }
                        _ => {
                            tally("subarray_unresolved");
                            JsValue::U8Array(U8ArrayData::MemView { ptr: 0, len: 0 })
                        }
                    };
                    tally("subarray");
                    caller.data_mut().refs.alloc(value) as i32
                },
            )
        }),
        ("__wbg_prototypesetcall_3e05eb9545565046", |linker| {
            reg(
                linker,
                "__wbg_prototypesetcall_3e05eb9545565046",
                |mut caller: Caller<'_, QoderWasmHost>,
                 dest_ptr: i32,
                 _dest_len: i32,
                 src_ref: i32| {
                    tally("setcall");
                    copy_set_call(&mut caller, dest_ptr, src_ref);
                },
            )
        }),
        ("__wbg_getRandomValues_d49329ff89a07af1", |linker| {
            reg(
                linker,
                "__wbg_getRandomValues_d49329ff89a07af1",
                |caller: Caller<'_, QoderWasmHost>, ptr: i32, len: i32| {
                    fill_random_memory(caller, ptr as usize, len as usize);
                },
            )
        }),
        ("__wbg_getRandomValues_c44a50d8cfdaebeb", |linker| {
            reg(
                linker,
                "__wbg_getRandomValues_c44a50d8cfdaebeb",
                |caller: Caller<'_, QoderWasmHost>, _reference: i32, arr_ref: i32| {
                    tally("random_ref");
                    if !matches!(
                        caller.data().refs.get(arr_ref as u32),
                        Some(JsValue::U8Array(_))
                    ) {
                        tally("random_ref_unresolved");
                    }
                    fill_random_via_ref(caller, arr_ref);
                },
            )
        }),
        ("__wbg_randomFillSync_6c25eac9869eb53c", |linker| {
            reg(
                linker,
                "__wbg_randomFillSync_6c25eac9869eb53c",
                |caller: Caller<'_, QoderWasmHost>, _reference: i32, arr_ref: i32| {
                    fill_random_via_ref(caller, arr_ref);
                },
            )
        }),
        ("__wbg_call_d578befcc3145dee", |linker| {
            reg(
                linker,
                "__wbg_call_d578befcc3145dee",
                |mut caller: Caller<'_, QoderWasmHost>,
                 _fn_ref: i32,
                 _this_ref: i32,
                 _arg_ref: i32|
                 -> i32 { caller.data_mut().refs.alloc(JsValue::Undefined) as i32 },
            )
        }),
        ("__wbg_Error_2e59b1b37a9a34c3", |linker| {
            reg(
                linker,
                "__wbg_Error_2e59b1b37a9a34c3",
                |mut caller: Caller<'_, QoderWasmHost>, ptr: i32, len: i32| -> i32 {
                    let message = caller
                        .data()
                        .memory
                        .map(|memory| memory.data(&caller))
                        .map(|data| {
                            String::from_utf8_lossy(&data[ptr as usize..(ptr + len) as usize])
                                .to_string()
                        })
                        .unwrap_or_default();
                    caller.data_mut().refs.alloc(JsValue::Str(message)) as i32
                },
            )
        }),
        ("__wbg___wbindgen_throw_81fc77679af83bc6", |linker| {
            reg(
                linker,
                "__wbg___wbindgen_throw_81fc77679af83bc6",
                |caller: Caller<'_, QoderWasmHost>, ptr: i32, len: i32| -> () {
                    let message = caller
                        .data()
                        .memory
                        .map(|memory| memory.data(&caller))
                        .map(|data| {
                            String::from_utf8_lossy(&data[ptr as usize..(ptr + len) as usize])
                                .to_string()
                        })
                        .unwrap_or_default();
                    panic!("qoder wasm host trap: {message}");
                },
            )
        }),
        ("__wbindgen_cast_0000000000000001", |linker| {
            reg(
                linker,
                "__wbindgen_cast_0000000000000001",
                |mut caller: Caller<'_, QoderWasmHost>, ptr: i32, len: i32| -> i32 {
                    caller
                        .data_mut()
                        .refs
                        .alloc(JsValue::U8Array(U8ArrayData::MemView {
                            ptr: ptr as u32,
                            len: len as u32,
                        })) as i32
                },
            )
        }),
        ("__wbindgen_cast_0000000000000002", |linker| {
            reg(
                linker,
                "__wbindgen_cast_0000000000000002",
                |mut caller: Caller<'_, QoderWasmHost>, ptr: i32, len: i32| -> i32 {
                    let text = caller
                        .data()
                        .memory
                        .map(|memory| memory.data(&caller))
                        .map(|data| {
                            String::from_utf8_lossy(&data[ptr as usize..(ptr + len) as usize])
                                .to_string()
                        })
                        .unwrap_or_default();
                    caller.data_mut().refs.alloc(JsValue::Str(text)) as i32
                },
            )
        }),
        ("__wbindgen_add_to_stack_pointer", |linker| {
            reg(
                linker,
                "__wbindgen_add_to_stack_pointer",
                |mut caller: Caller<'_, QoderWasmHost>, delta: i32| -> i32 {
                    let previous = caller.data().stack_pointer;
                    caller.data_mut().stack_pointer = previous.wrapping_add(delta);
                    previous
                },
            )
        }),
    ]
}

const STACK_POINTER_INITIAL: i32 = 0x0010_0000;

fn installer_for(field: &str) -> Option<Installer> {
    installers()
        .iter()
        .find(|(name, _)| *name == field)
        .map(|(_, installer)| *installer)
}

pub fn registry_field_count() -> usize {
    REGISTERED_HOST_FIELDS.len()
}

pub fn installed_host_count() -> usize {
    let engine = Engine::default();
    let mut linker = <Linker<QoderWasmHost>>::new(&engine);
    if register_host_imports(&mut linker).is_none() {
        return 0;
    }
    let rendered = format!("{linker:?}");
    match rendered.find("definitions: {") {
        Some(at) => rendered[at..].matches("HostFunc {").count(),
        None => 0,
    }
}

const _: () = {
    if REGISTERED_HOST_FIELDS.is_empty() {
        panic!("REGISTERED_HOST_FIELDS must name the registered host functions");
    }
};

trait QoderCaller {
    fn js_string(&self, reference: i32) -> String;
}

impl QoderCaller for Caller<'_, QoderWasmHost> {
    fn js_string(&self, reference: i32) -> String {
        match self.data().refs.get(reference as u32) {
            Some(JsValue::Str(text)) => text.clone(),
            Some(JsValue::Bool(value)) => value.to_string(),
            _ => String::new(),
        }
    }
}

fn fill_random_memory(mut caller: Caller<'_, QoderWasmHost>, ptr: usize, len: usize) {
    let mut buf = vec![0u8; len];
    fill_entropy(&mut buf);
    if let Some(memory) = caller.data().memory
        && let Err(error) = memory.write(&mut caller, ptr, &buf)
    {
        panic!("qoder wasm write random bytes failed: {error}");
    }
}

fn fill_random_buffer(buffer: &Arc<Mutex<Vec<u8>>>) {
    let mut data = buffer
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    fill_entropy(&mut data);
}

fn fill_entropy(bytes: &mut [u8]) {
    if getrandom::getrandom(bytes).is_err() {
        panic!("qoder wasm getrandom failed");
    }
}

fn copy_set_call(caller: &mut Caller<'_, QoderWasmHost>, dest_ptr: i32, src_ref: i32) {
    let view = match caller.data().refs.get(src_ref as u32) {
        Some(JsValue::U8Array(U8ArrayData::HostBuf(buffer))) => {
            let bytes = buffer.lock().map(|data| data.clone()).unwrap_or_default();
            Some((bytes, None))
        }
        Some(JsValue::U8Array(U8ArrayData::MemView { ptr, len })) => {
            Some((Vec::new(), Some((*ptr, *len))))
        }
        _ => None,
    };
    let (bytes, memory) = match view {
        Some((bytes, view)) => match (view, caller.data().memory) {
            (Some((ptr, len)), Some(memory)) => {
                let mut buf = vec![0u8; len as usize];
                match memory.read(&*caller, ptr as usize, &mut buf) {
                    Ok(()) => (buf, Some(memory)),
                    Err(_) => (Vec::new(), Some(memory)),
                }
            }
            _ => (bytes, None),
        },
        None => (Vec::new(), None),
    };
    if let (Some(memory), false) = (memory, bytes.is_empty()) {
        let _ = memory.write(caller, dest_ptr as usize, &bytes);
    }
}

fn fill_random_via_ref(caller: Caller<'_, QoderWasmHost>, arr_ref: i32) {
    match caller.data().refs.get(arr_ref as u32).cloned() {
        Some(JsValue::U8Array(U8ArrayData::HostBuf(buffer))) => fill_random_buffer(&buffer),
        Some(JsValue::U8Array(U8ArrayData::MemView { ptr, len })) => {
            fill_random_memory(caller, ptr as usize, len as usize);
        }
        _ => {}
    }
}
