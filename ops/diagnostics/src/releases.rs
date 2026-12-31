use crate::payload;
use chrono::Utc;
use reqwest::{Client, StatusCode, redirect::Policy};
use serde::Deserialize;
use std::{collections::BTreeMap, io, path::Path, time::Duration};
use tokio::fs;

const MANIFEST: &str = "https://neos.moecube.com/diagnostics-release.json";
const MANUAL: &str = "/etc/neos-diagnostics/releases";
const STATE: &str = "/var/lib/neos-diagnostic-releases/current.json";
const WEEK: i64 = 7 * 86400;
type Releases = BTreeMap<String, i64>;

async fn tracked(path: &Path, now: i64) -> io::Result<Releases> {
    let mut releases: Releases = match fs::read(path).await {
        Ok(bytes) => serde_json::from_slice(&bytes)?,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Releases::new()),
        Err(e) => return Err(e),
    };
    releases.retain(|_, seen| *seen >= now - WEEK);
    Ok(releases)
}

pub async fn registered(release: &str) -> io::Result<bool> {
    Ok(fs::read_to_string(MANUAL)
        .await?
        .lines()
        .any(|s| s == release)
        || tracked(Path::new(STATE), Utc::now().timestamp())
            .await?
            .contains_key(release))
}

#[derive(Deserialize)]
struct Manifest {
    release: String,
}

async fn update(path: &Path, data: &[u8], now: i64) -> io::Result<()> {
    // The static site can serve an HTML fallback before the initial rollout.
    if data.len() > 1024 || !data.trim_ascii_start().starts_with(b"{") {
        return Ok(());
    }
    let manifest: Manifest = serde_json::from_slice(data)?;
    if manifest
        .release
        .strip_prefix("neos-")
        .and_then(payload::uuid)
        .is_none()
    {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut releases = tracked(path, now).await?;
    releases.insert(manifest.release, now);
    // Only the release service can write this directory. Readers see a complete file.
    let temp = path.with_extension("tmp");
    fs::write(&temp, serde_json::to_vec(&releases)?).await?;
    fs::rename(temp, path).await
}

pub async fn sync() -> Result<(), Box<dyn std::error::Error>> {
    let now = Utc::now().timestamp();
    let mut response = Client::builder()
        .redirect(Policy::none())
        .timeout(Duration::from_secs(8))
        .build()?
        .get(format!("{MANIFEST}?minute={}", now / 60))
        .send()
        .await?;
    match response.status() {
        StatusCode::NOT_FOUND => return Ok(()),
        StatusCode::OK => (),
        _ => return Err("unexpected manifest response".into()),
    }
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if data.len() + chunk.len() > 1024 {
            return Ok(());
        }
        data.extend_from_slice(&chunk);
    }
    update(Path::new(STATE), &data, now).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn sync_preserves_state_on_invalid_or_missing_manifest() {
        let dir = std::env::temp_dir().join(format!("neos-release-{}", std::process::id()));
        fs::create_dir(&dir).await.unwrap();
        let path = dir.join("current.json");
        assert!(tracked(&path, 0).await.unwrap().is_empty());
        let id = "neos-ad1dfe9b-84df-4f17-983a-78347f189c88";
        let data = serde_json::json!({"release":id}).to_string();
        fs::write(&path, br#"{"old":1,"recent":100}"#)
            .await
            .unwrap();
        update(&path, data.as_bytes(), WEEK + 10).await.unwrap();
        let expected = Releases::from([(id.into(), WEEK + 10), ("recent".into(), 100)]);
        let saved = fs::read(&path).await.unwrap();
        assert_eq!(
            serde_json::from_slice::<Releases>(&saved).unwrap(),
            expected
        );
        update(&path, b"<html>", 123).await.unwrap();
        update(&path, &[b'{'; 1025], 123).await.unwrap();
        assert!(
            update(&path, br#"{"release":"neos-123"}"#, 123)
                .await
                .is_err()
        );
        assert_eq!(fs::read(&path).await.unwrap(), saved);
        assert!(tracked(&path, 2 * WEEK + 11).await.unwrap().is_empty());
        fs::remove_dir_all(dir).await.unwrap();
    }
}
