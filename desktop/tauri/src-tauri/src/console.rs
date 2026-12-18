//! Where the console is, and the token that opens it.
//!
//! Read again before every question rather than once at start: the app is
//! launched with the session, often before `ponos service run` has drawn its
//! token, and a console moved to another port is followed without a restart.
//! The same order as Ponos itself: the environment, then `[web]` in
//! `config.toml`, then the token the console drew and kept on disk.

use std::{env, fs, path::PathBuf};

use serde::Deserialize;

pub struct Console {
    /// `http://127.0.0.1:8787`, never with a trailing slash.
    pub base: String,
    /// Empty when there is none to be found: the console will say so.
    pub token: String,
}

#[derive(Deserialize, Default)]
struct File {
    #[serde(default)]
    web: Web,
}

#[derive(Deserialize, Default)]
struct Web {
    host: Option<String>,
    port: Option<u16>,
    token: Option<String>,
}

impl Console {
    pub fn find() -> Console {
        let web = fs::read_to_string(config_path())
            .ok()
            .and_then(|text| toml::from_str::<File>(&text).ok())
            .unwrap_or_default()
            .web;
        let base = given("PONOS_URL").unwrap_or_else(|| {
            let host = match web.host.as_deref() {
                // A console listening everywhere is reached here on the loopback.
                None | Some("") | Some("0.0.0.0") | Some("::") => "127.0.0.1".to_string(),
                Some(host) if host.contains(':') => format!("[{host}]"),
                Some(host) => host.to_string(),
            };
            format!("http://{host}:{}", web.port.unwrap_or(8787))
        });
        let token = given("PONOS_TOKEN")
            .or(web.token.filter(|token| !token.is_empty()))
            .or_else(|| fs::read_to_string(state_dir().join("web").join("token")).ok())
            .unwrap_or_default();
        Console {
            base: base.trim_end_matches('/').to_string(),
            token: token.trim().to_string(),
        }
    }

    /// A page of the console, with the token that sets its cookie: the
    /// console takes it out of the address at once and keeps the rest of the
    /// query (`server.landing`) — which is why a ticket is opened by
    /// `/?view=…`, the address the console's own links use, and not by a path.
    pub fn page(&self, path: &str) -> String {
        if self.token.is_empty() {
            return format!("{}{path}", self.base);
        }
        let join = if path.contains('?') { '&' } else { '?' };
        format!("{}{path}{join}token={}", self.base, encode(&self.token))
    }
}

fn given(name: &str) -> Option<String> {
    env::var(name).ok().filter(|value| !value.trim().is_empty())
}

fn home() -> PathBuf {
    env::var_os("HOME").map(PathBuf::from).unwrap_or_default()
}

fn config_path() -> PathBuf {
    if let Some(path) = given("PONOS_CONFIG") {
        return PathBuf::from(path);
    }
    given("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| home().join(".config"))
        .join("ponos")
        .join("config.toml")
}

fn state_dir() -> PathBuf {
    given("XDG_STATE_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| home().join(".local").join("state"))
        .join("ponos")
}

/// The token as a query value: `secrets.token_urlsafe` needs nothing, a token
/// written by hand in `config.toml` might.
fn encode(value: &str) -> String {
    value
        .bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (byte as char).to_string()
            }
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_carries_the_token_once() {
        let console = Console {
            base: "http://127.0.0.1:8787".into(),
            token: "a b".into(),
        };
        assert_eq!(console.page("/"), "http://127.0.0.1:8787/?token=a%20b");
        assert_eq!(
            console.page("/?view=console/tickets/read/1"),
            "http://127.0.0.1:8787/?view=console/tickets/read/1&token=a%20b"
        );
    }
}
