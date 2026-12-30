# syntax=docker/dockerfile:1
# CI builds this image once per commit; staging and production run that same one
# (.github/workflows/ci.yml and deploy.yml).
FROM rust:1.98-slim-bookworm AS chef
WORKDIR /app
# Images drawn by bots show names in any script and emojis: their own fonts only have letters.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        fonts-dejavu-core fonts-droid-fallback fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*
RUN cargo install --locked cargo-chef --version 0.1.79

# What the dependencies are, without the code: the same until a manifest or the
# lockfile changes.
FROM chef AS recipe
COPY Cargo.toml Cargo.lock ./
COPY crates crates
RUN cargo chef prepare --recipe-path recipe.json

FROM chef AS build
# The dependencies, in a layer of their own that later builds reuse.
COPY --from=recipe /app/recipe.json recipe.json
RUN cargo chef cook --release --locked --recipe-path recipe.json -p disblock-server
# Queries are checked against .sqlx (cargo sqlx prepare --workspace), not a live database.
ENV SQLX_OFFLINE=true
# crates/program embeds the Discord capability registry the web editor also reads.
COPY Cargo.toml Cargo.lock discord-capabilities.json ./
COPY crates crates
COPY migrations migrations
COPY .sqlx .sqlx
# The layer keeps the binary only, so the build cache stays small.
RUN cargo build --release --locked -p disblock-server \
    && mv target/release/disblock-server /usr/local/bin/disblock-server \
    && rm -rf target

FROM gcr.io/distroless/cc-debian12:nonroot
COPY --from=build /usr/local/bin/disblock-server /disblock-server
COPY --from=build /usr/share/fonts /usr/share/fonts
ARG RELEASE_VERSION=unknown
ENV RELEASE_VERSION=$RELEASE_VERSION
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["/disblock-server"]
