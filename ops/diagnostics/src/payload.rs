use chrono::{DateTime, NaiveDate, TimeDelta, Utc};
use serde::{Deserialize, Deserializer};
use serde_json::value::RawValue;
use std::collections::HashSet;
use uuid::{Uuid, Variant, Version};

pub fn uuid(value: &str) -> Option<Uuid> {
    let id = Uuid::parse_str(value).ok()?;
    (id.get_version() == Some(Version::Random)
        && id.get_variant() == Variant::RFC4122
        && id.to_string() == value)
        .then_some(id)
}

// Serde structs also accept positional arrays. Only accept named fields on the wire.
fn object<'a, T: Deserialize<'a>>(raw: &'a str) -> Option<T> {
    if !raw.trim_start().starts_with('{') {
        return None;
    }
    serde_json::from_str(raw).ok()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Visit {
    day: String,
    event_id: String,
    visitor_id: String,
}

pub fn visit(raw: &str, utc: DateTime<Utc>) -> Option<(NaiveDate, Uuid, Uuid)> {
    let visit: Visit = object(raw)?;
    let now = utc + TimeDelta::hours(8);
    let day = [now, now - TimeDelta::minutes(1)]
        .map(|time| time.date_naive())
        .into_iter()
        .find(|day| day.to_string() == visit.day)?;
    Some((day, uuid(&visit.event_id)?, uuid(&visit.visitor_id)?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Batch<'a> {
    case_id: String,
    release: String,
    #[serde(borrow)]
    events: Vec<&'a RawValue>,
}

pub fn batch(raw: &str) -> Option<(Uuid, String, Vec<&RawValue>)> {
    let batch: Batch = object(raw)?;
    let id = uuid(&batch.case_id)?;
    if !(1..=80).contains(&batch.release.len())
        || !batch
            .release
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-'))
        || !(1..=20).contains(&batch.events.len())
    {
        return None;
    }
    let mut seen = HashSet::new();
    for raw in &batch.events {
        let event: Event = object(raw.get())?;
        if !event.valid() || !seen.insert(event.seq) {
            return None;
        }
    }
    Some((id, batch.release, batch.events))
}

// Optional fields may be absent, but explicit null is invalid.
fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Event {
    seq: i32,
    event: String,
    route: String,
    #[serde(default, deserialize_with = "present")]
    game_no: Option<i32>,
    #[serde(default, deserialize_with = "present")]
    turn: Option<i32>,
    #[serde(default, deserialize_with = "present")]
    phase: Option<String>,
    #[serde(default, deserialize_with = "present")]
    error_kind: Option<String>,
}

impl Event {
    fn valid(&self) -> bool {
        self.seq > 0
            && self.game_no.is_none_or(|n| n > 0)
            && self.turn.is_none_or(|n| n > 0)
            && matches!(
                self.route.as_str(),
                "home" | "lobby" | "build" | "waiting_room" | "duel" | "side" | "other"
            )
            && matches!(
                self.phase.as_deref(),
                None | Some(
                    "DRAW"
                        | "STANDBY"
                        | "MAIN1"
                        | "BATTLE_START"
                        | "BATTLE_STEP"
                        | "DAMAGE"
                        | "DAMAGE_GAL"
                        | "BATTLE"
                        | "MAIN2"
                        | "END"
                )
            )
            && matches!(
                (self.event.as_str(), self.error_kind.as_deref()),
                (
                    "attempt"
                        | "room_joined"
                        | "game_started"
                        | "turn_changed"
                        | "phase_changed"
                        | "status"
                        | "left"
                        | "game_ended",
                    None,
                ) | (
                    "render_error"
                        | "route_error"
                        | "script_error"
                        | "unhandled_rejection"
                        | "connection_closed"
                        | "connection_error"
                        | "resource_error",
                    Some(
                        "ws_timeout"
                            | "ws_closed"
                            | "ws_error"
                            | "dispatch_error"
                            | "other"
                            | "TypeError"
                            | "ReferenceError"
                            | "RangeError"
                            | "SyntaxError"
                            | "Error",
                    ),
                ) | (
                    "resource_error",
                    Some(
                        "cdb_release_length"
                            | "cdb_release_etag"
                            | "cdb_release_last_modified"
                            | "cdb_prerelease_length"
                            | "cdb_prerelease_etag"
                            | "cdb_prerelease_last_modified",
                    ),
                )
            )
    }
}

#[cfg(test)]
mod tests;
