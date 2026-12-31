FROM rust:1-bookworm AS build
WORKDIR /work
COPY Cargo.toml Cargo.lock ./
RUN mkdir src && touch src/main.rs && cargo fetch --locked
COPY src src
RUN cargo test --release --locked && cargo build --release --locked

FROM postgres:17
RUN apt-get update && apt-get install -y --no-install-recommends nginx libfaketime && rm -rf /var/lib/apt/lists/*
COPY --from=build /work/target/release/neos-diagnostics /usr/local/bin/
