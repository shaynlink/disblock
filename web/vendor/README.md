# Vendored packages

## `@liliadb/wasm`

`liliadb-wasm-0.1.0-alpha.9.tgz` is the WebAssembly build of
[LiliaDB](https://github.com/shaynlink/liliadb), the local-first multimodel database
the editor keeps its browser data in. It is not published on npm yet, so it is
installed from this tarball (`"@liliadb/wasm": "file:vendor/…"` in `package.json`).

Built from LiliaDB `392ec24` with the fixes the WebAssembly target needs to run:

- `lilia-core` depends on `js-sys` for wasm32 (used by `temporal.rs`).
- `lilia-sqlite-native` registers the `series` and `decimal` SQLite extensions on
  native targets only; on wasm32 SQLite comes from `sqlite-wasm-rs` without them.
- `lilia-core` and `lilia-storage-sqlite` read clocks through `web-time`:
  `std::time::{Instant, SystemTime}` panic on `wasm32-unknown-unknown`.
- `lilia-wasm` accepts the `opfs-sahpool` VFS name the TypeScript SDK sends, so
  databases persist in OPFS instead of failing on a native file path.

To rebuild it, from the LiliaDB checkout (Homebrew LLVM provides the wasm32 C compiler,
and `wasm-bindgen-cli` must match the `wasm-bindgen` version in LiliaDB's `Cargo.lock`):

```bash
CFLAGS_wasm32_unknown_unknown="-DSQLITE_ENABLE_GEOPOLY" \
CC_wasm32_unknown_unknown=/opt/homebrew/opt/llvm/bin/clang \
AR_wasm32_unknown_unknown=/opt/homebrew/opt/llvm/bin/llvm-ar \
cargo build --target wasm32-unknown-unknown --release -p lilia-wasm
```

```bash
wasm-bindgen --target web --out-dir packages/wasm/pkg target/wasm32-unknown-unknown/release/lilia_wasm.wasm
```

```bash
pnpm --filter @liliadb/wasm build && cd packages/wasm && npm pack --pack-destination <disblock>/web/vendor
```

Then run `pnpm install` in `web/`. Once `@liliadb/wasm` is on npm, replace the
`file:` specifier with its version and delete this directory.
