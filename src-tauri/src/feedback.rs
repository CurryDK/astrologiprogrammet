//! "Send feedback": what the user writes is posted to a small relay
//! (`relay/worker.js`), which turns it into an issue on GitHub.
//!
//! A message is stored before it is sent and removed once the relay has
//! taken it, so one written without a connection goes out the next time the
//! program starts.
//!
//! The relay's address and key are given to the build as the environment
//! variables below (repository secrets in the release workflow). The key
//! only lets the program hand in messages; nothing can be read with it.

use std::collections::BTreeMap;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::{Database, db};

const RELAY_URL: Option<&str> = option_env!("FEEDBACK_RELAY_URL");
const RELAY_KEY: Option<&str> = option_env!("FEEDBACK_RELAY_KEY");

const MAX_MESSAGE_CHARS: usize = 10_000;
/// A screenshot larger than this (as base64 text) is left out by the interface.
const MAX_SCREENSHOT_CHARS: usize = 6 * 1024 * 1024;

/// One message from the user, as the relay receives it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Feedback {
    /// A UUID made by the interface; names the screenshot file at the relay,
    /// so a message sent twice does not store its picture twice.
    id: String,
    kind: FeedbackKind,
    message: String,
    /// Facts about the program at that moment: version, view, window size.
    context: BTreeMap<String, String>,
    /// The settings as JSON text.
    settings: Option<String>,
    /// The open chart as JSON text, when the user chose to attach it.
    chart: Option<String>,
    /// A PNG of the window as base64, when the user chose to attach it.
    screenshot: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum FeedbackKind {
    Bug,
    Wish,
}

impl Feedback {
    fn validate(&self) -> Result<(), String> {
        if self.message.trim().is_empty() {
            return Err("beskeden er tom".to_string());
        }
        if self.message.chars().count() > MAX_MESSAGE_CHARS {
            return Err("beskeden er for lang".to_string());
        }
        if self.screenshot.as_ref().is_some_and(|picture| picture.len() > MAX_SCREENSHOT_CHARS) {
            return Err("skærmbilledet er for stort".to_string());
        }
        Ok(())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackOutcome {
    /// False when the message could not be delivered now; it is then kept
    /// and sent the next time the program starts.
    sent: bool,
}

/// The relay this build posts to; `None` in a build made without one.
fn relay() -> Option<(&'static str, &'static str)> {
    match (RELAY_URL, RELAY_KEY) {
        (Some(url), Some(key)) if !url.is_empty() && !key.is_empty() => Some((url, key)),
        _ => None,
    }
}

fn client() -> Result<reqwest::Client, String> {
    // As the updater does: one TLS provider for the process, whoever comes first.
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())
}

/// Only one delivery runs at a time, so no message is posted twice.
static DELIVERING: tauri::async_runtime::Mutex<()> = tauri::async_runtime::Mutex::const_new(());

/// Posts every stored message, oldest first, and removes those the relay
/// took. Returns the row ids that were delivered.
async fn deliver(app: &tauri::AppHandle) -> Result<Vec<i64>, String> {
    let Some((url, key)) = relay() else { return Ok(Vec::new()) };
    let _one_at_a_time = DELIVERING.lock().await;
    let pending = app.state::<Database>().with(db::pending_feedback)?;
    if pending.is_empty() {
        return Ok(Vec::new());
    }
    let client = client()?;
    let mut delivered = Vec::new();
    for (id, payload) in pending {
        let answer = client
            .post(url)
            .bearer_auth(key)
            .header("content-type", "application/json")
            .body(payload)
            .send()
            .await;
        match answer {
            Ok(response) if response.status().is_success() => {
                app.state::<Database>().with(|c| db::delete_feedback(c, id))?;
                delivered.push(id);
            }
            Ok(response) => eprintln!("feedback {id} not delivered: relay answered {}", response.status()),
            // No connection: the rest would fail the same way.
            Err(error) => {
                eprintln!("feedback {id} not delivered: {error}");
                break;
            }
        }
    }
    Ok(delivered)
}

/// Sends a message from the user to the developer. It is stored first, so
/// it is not lost when there is no connection.
#[tauri::command]
pub async fn feedback_send(app: tauri::AppHandle, feedback: Feedback) -> Result<FeedbackOutcome, String> {
    feedback.validate()?;
    if relay().is_none() {
        return Err("denne udgave af programmet kan ikke sende feedback".to_string());
    }
    let payload = serde_json::to_string(&feedback).map_err(|e| e.to_string())?;
    let id = app.state::<Database>().with(|c| db::queue_feedback(c, &payload))?;
    let delivered = deliver(&app).await?;
    Ok(FeedbackOutcome { sent: delivered.contains(&id) })
}

/// Sends what was written earlier without a connection. Called at startup.
pub fn deliver_stored(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        if let Err(error) = deliver(&app).await {
            eprintln!("stored feedback not delivered: {error}");
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feedback(message: &str) -> Feedback {
        Feedback {
            id: "3f2b8c1e-0a4d-4e6f-9b7a-1c2d3e4f5a6b".to_string(),
            kind: FeedbackKind::Bug,
            message: message.to_string(),
            context: BTreeMap::from([("version".to_string(), "0.12.0".to_string())]),
            settings: None,
            chart: None,
            screenshot: None,
        }
    }

    #[test]
    fn an_empty_or_oversized_message_is_refused() {
        assert!(feedback("Månen står forkert").validate().is_ok());
        assert!(feedback("  \n ").validate().is_err());
        assert!(feedback(&"a".repeat(MAX_MESSAGE_CHARS + 1)).validate().is_err());
        let big = Feedback { screenshot: Some("A".repeat(MAX_SCREENSHOT_CHARS + 1)), ..feedback("x") };
        assert!(big.validate().is_err());
    }

    #[test]
    fn the_relay_gets_the_field_names_it_reads() {
        let json = serde_json::to_value(feedback("x")).unwrap();
        assert_eq!(json["kind"], "bug");
        assert_eq!(json["context"]["version"], "0.12.0");
        assert!(json["screenshot"].is_null());
    }
}
