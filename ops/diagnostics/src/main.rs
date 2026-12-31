mod payload;
mod releases;

use axum::{
    Router,
    body::to_bytes,
    extract::Request,
    http::{HeaderMap, Method, StatusCode as Status, header::*},
    response::{IntoResponse, Response},
};
use chrono::Utc;
use std::{
    collections::BTreeMap, env, fs, io, os::unix::fs::FileTypeExt, process::ExitCode, sync::Mutex,
    time::Duration,
};
use tokio::{
    net::UnixListener,
    sync::Semaphore,
    time::{sleep, timeout},
};
use tokio_postgres::{
    Config, NoTls, Row,
    types::{Json, ToSql},
};

const SOCKET: &str = "/var/lib/neos-ingress/http.sock";
const ORIGINS: [&str; 2] = ["https://neos.moecube.com", "https://www.neos.moe"];
static OUTCOMES: Mutex<BTreeMap<u16, u64>> = Mutex::new(BTreeMap::new());
// Keep independent connection budgets so blocked visits cannot starve diagnostics.
static VISITS: Semaphore = Semaphore::const_new(4);
static EVENTS: Semaphore = Semaphore::const_new(4);

#[tokio::main(worker_threads = 2)]
async fn main() -> ExitCode {
    let result = match env::args().nth(1).as_deref() {
        Some("serve") => serve().await.map_err(Into::into),
        Some("sync-release") => releases::sync().await,
        _ => {
            eprintln!("usage: neos-diagnostics serve|sync-release");
            return ExitCode::FAILURE;
        }
    };
    if result.is_err() {
        eprintln!("diagnostics operation failed");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}

async fn serve() -> io::Result<()> {
    if fs::symlink_metadata(SOCKET).is_ok_and(|m| m.file_type().is_socket()) {
        fs::remove_file(SOCKET)?;
    }
    let listener = UnixListener::bind(SOCKET)?;
    tokio::spawn(async {
        loop {
            sleep(Duration::from_secs(60)).await;
            let counts = std::mem::take(&mut *OUTCOMES.lock().unwrap());
            if !counts.is_empty() {
                println!("diagnostics_http {}", serde_json::json!(counts));
            }
        }
    });
    axum::serve(listener, Router::new().fallback(handle)).await
}

async fn handle(request: Request) -> Response {
    let mut headers = HeaderMap::new();
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(VARY, HeaderValue::from_static("Origin"));
    let status = timeout(Duration::from_secs(5), dispatch(request, &mut headers))
        .await
        .unwrap_or(Err(Status::SERVICE_UNAVAILABLE))
        .err()
        .unwrap_or(Status::NO_CONTENT);
    *OUTCOMES.lock().unwrap().entry(status.as_u16()).or_default() += 1;
    (status, headers).into_response()
}

fn header(headers: &HeaderMap, key: HeaderName) -> Option<&str> {
    let mut all = headers.get_all(key).iter();
    let value = all.next()?.to_str().ok()?;
    all.next().is_none().then_some(value)
}

async fn dispatch(req: Request, response: &mut HeaderMap) -> Result<(), Status> {
    let visit = match req.uri().path() {
        "/v1/visits" => true,
        "/v1/events" => false,
        _ => return Err(Status::NOT_FOUND),
    };
    if req.uri().query().is_some() {
        return Err(Status::NOT_FOUND);
    }
    let headers = req.headers();
    let origin = header(headers, ORIGIN).ok_or(Status::FORBIDDEN)?;
    if !ORIGINS.contains(&origin) {
        return Err(Status::FORBIDDEN);
    }
    response.insert(ACCESS_CONTROL_ALLOW_ORIGIN, headers[ORIGIN].clone());
    if req.method() == Method::OPTIONS {
        if header(headers, ACCESS_CONTROL_REQUEST_METHOD) != Some("POST")
            || headers
                .get_all(ACCESS_CONTROL_REQUEST_HEADERS)
                .iter()
                .any(|value| {
                    !value.to_str().is_ok_and(|list| {
                        list.split(',').all(|key| {
                            key.trim().is_empty() || key.trim().eq_ignore_ascii_case("Content-Type")
                        })
                    })
                })
        {
            return Err(Status::FORBIDDEN);
        }
        response.insert(
            ACCESS_CONTROL_ALLOW_METHODS,
            HeaderValue::from_static("POST"),
        );
        response.insert(
            ACCESS_CONTROL_ALLOW_HEADERS,
            HeaderValue::from_static("Content-Type"),
        );
        return Ok(());
    }
    if req.method() != Method::POST {
        return Err(Status::METHOD_NOT_ALLOWED);
    }
    if !header(headers, CONTENT_TYPE).is_some_and(|v| {
        v.split(';')
            .next()
            .unwrap_or_default()
            .eq_ignore_ascii_case("application/json")
    }) {
        return Err(Status::UNSUPPORTED_MEDIA_TYPE);
    }
    let limit = if visit { 256 } else { 16384 };
    let size = header(headers, CONTENT_LENGTH)
        .and_then(|v| v.parse::<usize>().ok())
        .filter(|n| (1..=limit).contains(n))
        .ok_or(Status::PAYLOAD_TOO_LARGE)?;
    let body = to_bytes(req.into_body(), limit)
        .await
        .map_err(|_| Status::BAD_REQUEST)?;
    if body.len() != size {
        return Err(Status::BAD_REQUEST);
    }
    let raw = std::str::from_utf8(&body).map_err(|_| Status::BAD_REQUEST)?;
    let unavailable = Status::SERVICE_UNAVAILABLE;
    if visit {
        let (day, event, visitor) = payload::visit(raw, Utc::now()).ok_or(Status::BAD_REQUEST)?;
        let _permit = VISITS.try_acquire().map_err(|_| unavailable)?;
        query(
            "SELECT collect_visit($1, $2, $3)",
            &[&day, &event, &visitor],
        )
        .await?;
    } else {
        let (id, release, events) = payload::batch(raw).ok_or(Status::BAD_REQUEST)?;
        if !releases::registered(&release)
            .await
            .map_err(|_| unavailable)?
        {
            return Err(Status::CONFLICT);
        }
        let _permit = EVENTS.try_acquire().map_err(|_| unavailable)?;
        let result = query(
            "SELECT collect_batch($1, $2, $3)",
            &[&id, &release, &Json(events)],
        )
        .await?;
        if !result.get::<_, bool>(0) {
            return Err(Status::TOO_MANY_REQUESTS);
        }
    }
    Ok(())
}

async fn query(sql: &str, params: &[&(dyn ToSql + Sync)]) -> Result<Row, Status> {
    let (client, connection) = Config::new()
        .host_path("/var/run/postgresql")
        .user("neos_collector")
        .dbname("neos_diagnostics")
        .connect_timeout(Duration::from_secs(2))
        .options("-c statement_timeout=2000")
        .connect(NoTls)
        .await
        .map_err(|_| Status::SERVICE_UNAVAILABLE)?;
    // Drive the connection inside the request. Cancelling or timing out drops
    // the socket before the caller releases the endpoint's semaphore permit.
    tokio::select! {
        result = client.query_one(sql, params) => result.map_err(|_| Status::SERVICE_UNAVAILABLE),
        _ = connection => Err(Status::SERVICE_UNAVAILABLE),
    }
}
