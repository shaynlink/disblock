# syntax=docker/dockerfile:1
FROM rust:1.98-slim-bookworm AS build
WORKDIR /app
# Images drawn by bots show names in any script and emojis: their own fonts only have letters.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        fonts-dejavu-core fonts-droid-fallback fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*
# Queries are checked against .sqlx (cargo sqlx prepare --workspace), not a live database.
ENV SQLX_OFFLINE=true
# crates/program embeds the Discord capability registry the web editor also reads.
COPY Cargo.toml Cargo.lock discord-capabilities.json ./
COPY crates crates
COPY migrations migrations
COPY .sqlx .sqlx
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/app/target \
    cargo build --release --locked -p disblock-server \
    && cp target/release/disblock-server /usr/local/bin/disblock-server

FROM gcr.io/distroless/cc-debian12:nonroot
COPY --from=build /usr/local/bin/disblock-server /disblock-server
COPY --from=build /usr/share/fonts /usr/share/fonts
ARG RELEASE_VERSION=unknown
ENV RELEASE_VERSION=$RELEASE_VERSION
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["/disblock-server"]
