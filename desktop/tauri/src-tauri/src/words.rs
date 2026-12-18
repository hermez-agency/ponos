//! What the icon and its menu say, in the desktop's language.
//!
//! French or English, as Ponos speaks: French when the session's locale is,
//! English otherwise. The words live here rather than in the console because
//! the icon has to speak when the console does not answer.

use std::env;

use crate::status::{Blocked, Look, Seen, Trouble};

pub struct Words {
    pub french: bool,
}

impl Words {
    pub fn of_the_session() -> Words {
        let locale = ["LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG"]
            .iter()
            .filter_map(|name| env::var(name).ok())
            .find(|value| !value.is_empty())
            .unwrap_or_default();
        Words {
            french: locale.starts_with("fr"),
        }
    }

    fn say(&self, en: &str, fr: &str) -> String {
        if self.french { fr } else { en }.to_string()
    }

    /// The sentence the icon stands for: its tooltip, and the menu's first line.
    pub fn summary(&self, seen: &Seen, address: &str) -> String {
        match seen {
            Seen::Unreachable(Trouble::Down) => {
                self.say("The console does not answer", "La console ne répond pas")
                    + &format!(" ({address})")
            }
            Seen::Unreachable(Trouble::Refused) => self.say(
                "The console refuses the token",
                "La console refuse le jeton",
            ),
            Seen::Unreachable(Trouble::Old) => self.say(
                "This Ponos is older than the app: update it",
                "Ce Ponos est plus ancien que l'application : mets-le à jour",
            ),
            Seen::Answer(answer) => match seen.look() {
                Look::Stopped => self.say(
                    &format!(
                        "The daemon is not running ({}): nothing moves",
                        answer.daemon
                    ),
                    &format!(
                        "Le daemon ne tourne pas ({}) : rien n'avance",
                        answer.daemon
                    ),
                ),
                Look::Blocked => {
                    let count = answer.blocked.len();
                    if count == 1 {
                        self.say(
                            "I am blocked: 1 ticket is waiting for you",
                            "Je suis bloqué : 1 ticket attend une réponse",
                        )
                    } else {
                        self.say(
                            &format!("I am blocked: {count} tickets are waiting for you"),
                            &format!("Je suis bloqué : {count} tickets attendent une réponse"),
                        )
                    }
                }
                Look::Working => {
                    let count = answer.running;
                    if count == 1 {
                        self.say("Working on 1 ticket", "Je travaille sur 1 ticket")
                    } else {
                        self.say(
                            &format!("Working on {count} tickets"),
                            &format!("Je travaille sur {count} tickets"),
                        )
                    }
                }
                Look::Idle => self.say(
                    "All is well: nothing running, nothing blocked",
                    "Tout va bien : rien en cours, rien de bloqué",
                ),
            },
        }
    }

    pub fn daemon(&self, seen: &Seen) -> String {
        match seen {
            Seen::Answer(answer) if answer.daemon == "running" => {
                self.say("Daemon: running", "Daemon : en marche")
            }
            Seen::Answer(answer) => self.say(
                &format!("Daemon: not running ({})", answer.daemon),
                &format!("Daemon : arrêté ({})", answer.daemon),
            ),
            Seen::Unreachable(_) => self.say("Daemon: out of reach", "Daemon : injoignable"),
        }
    }

    /// A blocked ticket, as a line of the menu.
    pub fn ticket(&self, ticket: &Blocked) -> String {
        let name = if ticket.public_id.is_empty() {
            ticket.title.clone()
        } else {
            format!("{} — {}", ticket.public_id, ticket.title)
        };
        let name = shorten(&name, 60);
        let why = if self.french {
            &ticket.why.fr
        } else {
            &ticket.why.en
        };
        if why.is_empty() {
            name
        } else {
            format!("{name} ({why})")
        }
    }

    pub fn notification(&self, ticket: &Blocked) -> (String, String) {
        (
            self.say("Ponos is blocked", "Ponos est bloqué"),
            self.ticket(ticket),
        )
    }

    pub fn open(&self) -> String {
        self.say("Open Ponos", "Ouvrir Ponos")
    }
    pub fn blocked_header(&self) -> String {
        self.say("Blocked tickets", "Tickets bloqués")
    }
    pub fn more(&self, count: usize) -> String {
        self.say(
            &format!("…and {count} more"),
            &format!("…et {count} de plus"),
        )
    }
    pub fn restart(&self) -> String {
        self.say("Restart the daemon", "Relancer le daemon")
    }
    pub fn restart_failed(&self) -> (String, String) {
        (
            self.say("The daemon did not restart", "Le daemon n'a pas redémarré"),
            self.say(
                "systemctl --user restart ponos.service failed",
                "systemctl --user restart ponos.service a échoué",
            ),
        )
    }
    pub fn autostart(&self) -> String {
        self.say("Start with the session", "Lancer à l'ouverture de session")
    }
    pub fn quit(&self) -> String {
        self.say("Quit", "Quitter")
    }
}

/// A line cut on a character, not a byte: the menu is no place for a whole title.
fn shorten(text: &str, most: usize) -> String {
    if text.chars().count() <= most {
        return text.to_string();
    }
    let kept: String = text.chars().take(most - 1).collect();
    format!("{}…", kept.trim_end())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::status::{Desktop, Words as Said};

    fn blocked(count: usize) -> Seen {
        let ticket = Blocked {
            id: "a".into(),
            public_id: "PON-1".into(),
            title: "Une application de bureau".into(),
            why: Said {
                en: "Question asked".into(),
                fr: "Question posée".into(),
            },
        };
        Seen::Answer(Desktop {
            state: "blocked".into(),
            daemon: "running".into(),
            running: 0,
            blocked: vec![ticket; count],
        })
    }

    #[test]
    fn blocked_says_how_many_wait() {
        let french = Words { french: true };
        assert_eq!(
            french.summary(&blocked(2), ""),
            "Je suis bloqué : 2 tickets attendent une réponse"
        );
        assert_eq!(
            french.summary(&blocked(1), ""),
            "Je suis bloqué : 1 ticket attend une réponse"
        );
    }

    #[test]
    fn a_ticket_line_says_why_it_stopped() {
        let english = Words { french: false };
        let line = english.ticket(&blocked(1).blocked()[0]);
        assert_eq!(line, "PON-1 — Une application de bureau (Question asked)");
    }

    #[test]
    fn a_long_title_is_cut_on_a_character() {
        assert_eq!(shorten("ééééé", 3), "éé…");
    }
}
