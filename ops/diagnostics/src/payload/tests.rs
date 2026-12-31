use super::*;
use serde_json::{Value, json};

const ID: &str = "ad1dfe9b-84df-4f17-983a-78347f189c88";

fn envelope(events: Value) -> Value {
    json!({"case_id":ID, "release":"test-build", "events":events})
}

fn event() -> Value {
    json!({"seq":1, "event":"render_error", "error_kind":"TypeError", "route":"lobby"})
}

#[test]
fn batch_preserves_validated_events() {
    let events = json!([event(), {"seq":2, "event":"phase_changed", "game_no":1, "turn":2,
                                  "phase":"MAIN1", "route":"duel"}]);
    let body = envelope(events.clone()).to_string();
    let (id, release, data) = batch(&body).unwrap();
    assert_eq!(id.to_string(), ID);
    assert_eq!(release, "test-build");
    assert_eq!(serde_json::to_value(data).unwrap(), events);
}

#[test]
fn database_mismatches_only_apply_to_resource_errors() {
    for source in ["release", "prerelease"] {
        for field in ["length", "etag", "last_modified"] {
            let mut item = event();
            item["error_kind"] = json!(format!("cdb_{source}_{field}"));
            assert!(batch(&envelope(json!([item])).to_string()).is_none());
            item["event"] = json!("resource_error");
            assert!(batch(&envelope(json!([item])).to_string()).is_some());
        }
    }
    let mut item = event();
    item["event"] = json!("resource_error");
    item["error_kind"] = json!("cdb_release_arbitrary");
    assert!(batch(&envelope(json!([item])).to_string()).is_none());
}

#[test]
fn batch_rejects_wrong_types_null_unknown_fields_and_invalid_ranges() {
    for (key, value) in [
        ("message", json!("text")),
        ("event", json!("status")),
        ("seq", json!(true)),
        ("route", json!("/")),
        ("phase", json!("invalid")),
        ("error_kind", Value::Null),
        ("game_no", Value::Null),
        ("seq", json!(0)),
        ("turn", json!(-1)),
        ("seq", json!(2147483648_u32)),
        ("seq", json!(1.0)),
    ] {
        let mut item = event();
        item[key] = value;
        assert!(
            batch(&envelope(json!([item])).to_string()).is_none(),
            "{key}"
        );
    }
    for release in [json!(""), json!("x".repeat(81)), json!("x/y")] {
        let mut body = envelope(json!([event()]));
        body["release"] = release;
        assert!(batch(&body.to_string()).is_none());
    }
}

#[test]
fn rejects_duplicate_keys_and_positional_arrays() {
    let raw = envelope(json!([event()])).to_string();
    for bad in [
        raw.replace("{\"case_id\"", "{\"release\":\"test-build\",\"case_id\""),
        raw.replace("\"seq\":1", "\"seq\":1,\"seq\":2"),
        json!([ID, "test-build", [event()]]).to_string(),
        envelope(json!([[1, "status", "lobby"]])).to_string(),
    ] {
        assert_ne!(raw, bad);
        assert!(batch(&bad).is_none());
    }
}

#[test]
fn batch_limits_and_unique_sequences() {
    assert!(batch(&envelope(json!([])).to_string()).is_none());
    assert!(batch(&envelope(json!([event(), event()])).to_string()).is_none());
    let mut items = Vec::new();
    for seq in 1..=21 {
        let mut item = event();
        item["seq"] = json!(seq);
        items.push(item);
        assert_eq!(
            batch(&envelope(json!(items)).to_string()).is_some(),
            seq <= 20
        );
    }
}

fn midnight() -> DateTime<Utc> {
    "2026-12-31T16:00:00Z".parse().unwrap()
}

fn view() -> Value {
    json!({"day":"2027-01-01", "event_id":ID,"visitor_id":"9cecd0d7-34c8-4e53-b35d-1894512705a8"})
}

#[test]
fn beijing_midnight_grace_period() {
    let mut data = view();
    let boundary = midnight();
    assert!(visit(&data.to_string(), boundary - TimeDelta::seconds(1)).is_none());
    assert_eq!(
        visit(&data.to_string(), boundary).unwrap().0.to_string(),
        "2027-01-01"
    );
    data["day"] = json!("2026-12-31");
    assert_eq!(
        visit(&data.to_string(), boundary + TimeDelta::seconds(59))
            .unwrap()
            .0
            .to_string(),
        "2026-12-31"
    );
    assert!(visit(&data.to_string(), boundary + TimeDelta::minutes(1)).is_none());
}

#[test]
fn visit_requires_three_exact_fields_and_canonical_uuid_v4() {
    for (key, value) in [
        ("url", json!("/")),
        ("case_id", json!(ID)),
        ("day", json!("20270101")),
        ("visitor_id", json!("user")),
        ("visitor_id", Value::Null),
        ("event_id", json!(123)),
        ("visitor_id", json!(ID.to_uppercase())),
        ("event_id", json!(ID.replace("4f17", "1f17"))),
        ("event_id", json!(ID.replace("983a", "183a"))),
        ("event_id", json!(ID.replace('-', ""))),
    ] {
        let mut data = view();
        data[key] = value;
        assert!(visit(&data.to_string(), midnight()).is_none(), "{key}");
    }
    let duplicate = view().to_string().replace('{', "{\"day\":\"2027-01-01\",");
    for raw in ["[]", "{}", &duplicate] {
        assert!(visit(raw, midnight()).is_none());
    }
}
