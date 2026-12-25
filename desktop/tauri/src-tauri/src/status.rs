//! What the console says of Ponos, through `/api/desktop` — or why it says nothing.

use std::time::Duration;

use serde::Deserialize;

use crate::console::Console;

#[derive(Deserialize, Clone, PartialEq, Debug)]
pub struct Words {
    pub en: String,
    pub fr: String,
}

#[derive(Deserialize, Clone, PartialEq, Debug)]
pub struct Blocked {
    pub id: String,
    pub public_id: String,
    pub title: String,
    pub why: Words,
}

/// The answer of `/api/desktop`: a key renamed here or in the console breaks
/// every app already installed.
#[derive(Deserialize, Clone, PartialEq, Debug)]
pub struct Desktop {
    pub state: String,
    pub daemon: String,
    pub running: u32,
    pub blocked: Vec<Blocked>,
}

/// Why the console said nothing usable.
#[derive(Clone, PartialEq, Debug)]
pub enum Trouble {
    /// Nothing answers at its address: `ponos-web.service` is down.
    Down,
    /// It answered, and refused the token.
    Refused,
    /// It answered, and does not know `/api/desktop`: a Ponos older than the app.
    Old,
}

#[derive(Clone, PartialEq, Debug)]
pub enum Seen {
    Answer(Desktop),
    Unreachable(Trouble),
}

/// The four faces of the icon.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Look {
    Idle,
    Working,
    Blocked,
    Stopped,
}

impl Seen {
    pub fn look(&self) -> Look {
        match self {
            Seen::Answer(answer) => match answer.state.as_str() {
                "idle" => Look::Idle,
                "working" => Look::Working,
                "blocked" => Look::Blocked,
                _ => Look::Stopped,
            },
            Seen::Unreachable(_) => Look::Stopped,
        }
    }

    pub fn blocked(&self) -> &[Blocked] {
        match self {
            Seen::Answer(answer) => &answer.blocked,
            Seen::Unreachable(_) => &[],
        }
    }

    /// Whether the console answered at all — the window can then be pointed at it.
    pub fn reached(&self) -> bool {
        !matches!(self, Seen::Unreachable(Trouble::Down))
    }
}

pub fn ask(console: &Console) -> Seen {
    let request = ureq::get(&format!("{}/api/desktop", console.base))
        .timeout(Duration::from_secs(5))
        .set("Authorization", &format!("Bearer {}", console.token));
    match request.call() {
        Ok(response) => match response.into_json::<Desktop>() {
            Ok(answer) => Seen::Answer(answer),
            Err(_) => Seen::Unreachable(Trouble::Old),
        },
        Err(ureq::Error::Status(401 | 403, _)) => Seen::Unreachable(Trouble::Refused),
        Err(ureq::Error::Status(_, _)) => Seen::Unreachable(Trouble::Old),
        Err(ureq::Error::Transport(_)) => Seen::Unreachable(Trouble::Down),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_console_answer_reads_as_the_route_declares() {
        let text = r#"{"state":"blocked","daemon":"running","running":1,
            "blocked":[{"id":"abc","public_id":"PON-7","title":"T",
            "why":{"en":"Question asked","fr":"Question posée"}}]}"#;
        let answer: Desktop = serde_json::from_str(text).unwrap();
        let seen = Seen::Answer(answer);
        assert_eq!(seen.look(), Look::Blocked);
        assert_eq!(seen.blocked()[0].public_id, "PON-7");
    }

    #[test]
    fn a_console_out_of_reach_is_the_stopped_face() {
        assert_eq!(Seen::Unreachable(Trouble::Down).look(), Look::Stopped);
        assert!(!Seen::Unreachable(Trouble::Down).reached());
        assert!(Seen::Unreachable(Trouble::Refused).reached());
    }
}
