use std::collections::HashMap;

/// The client facts a request carries: the key it authenticates with, the model it names, and the headers the
/// configuration states.
pub struct Client<'a> {
    pub api_key: &'a str,
    pub model: &'a str,
    pub custom_headers: Option<&'a HashMap<String, String>>,
}

/// One request as the transport handed it and as it goes on the wire: the address, the body, and every header the
/// provider states of its own.
pub struct Wire {
    pub url: String,
    pub body: String,
    pub headers: Vec<(&'static str, String)>,
}

/// The frame a stream of the qoder gateway carries, read off the envelope it is sealed in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Frame {
    Data(String),
    Done,
    Skip,
}

/// The codebuddy face of the transport: every header the request carries for the host it is addressed to, and the body
/// as the transport handed it.
pub fn codebuddy(client: &Client<'_>, url: &str, body: &str) -> Wire {
    let facts = lvpa_codebuddy_adapter::Headers {
        custom_headers: client.custom_headers,
        api_key: client.api_key,
    };
    Wire {
        url: url.to_string(),
        body: body.to_string(),
        headers: lvpa_codebuddy_adapter::headers(facts, body).collect(),
    }
}

/// The qoder face of the transport: the body and the headers the gateway reads a request by once it is signed.
pub fn qoder(client: &Client<'_>, url: &str, body: &str) -> Wire {
    let signing = lvpa_qoder_adapter::Signing {
        model: client.model,
        api_key: client.api_key,
        custom_headers: client.custom_headers,
        request: lvpa_qoder_adapter::UnsignedRequest { url, body },
    };
    let signed = lvpa_qoder_adapter::signed_outgoing(&signing, Some(body));
    Wire {
        url: signed.url,
        body: signed.body,
        headers: signed.headers,
    }
}

/// Whether a request is addressed to a provider this product answers for.
pub fn answers_for(url: &str) -> bool {
    lvpa_codebuddy_adapter::is_codebuddy_url(url) || lvpa_qoder_adapter::is_qoder_url(url)
}

/// The one request this product states for an address: the face of the provider it is addressed to, and the request as
/// the transport handed it for every other address.
pub fn wire<'a>(client: &Client<'_>, url: &'a str, body: &'a str) -> Wire {
    if lvpa_codebuddy_adapter::is_codebuddy_url(url) {
        return codebuddy(client, url, body);
    }
    if lvpa_qoder_adapter::is_qoder_url(url) {
        return qoder(client, url, body);
    }
    Wire {
        url: url.to_string(),
        body: body.to_string(),
        headers: Vec::new(),
    }
}

pub fn frame(line: &str) -> Option<Frame> {
    Some(match lvpa_qoder_adapter::unfold_frame(line)? {
        lvpa_qoder_adapter::UnfoldedFrame::Data(data) => Frame::Data(data),
        lvpa_qoder_adapter::UnfoldedFrame::Done => Frame::Done,
        lvpa_qoder_adapter::UnfoldedFrame::Skip => Frame::Skip,
    })
}
