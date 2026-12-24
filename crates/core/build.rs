fn main() {
    // `sqlx::migrate!` embeds these files in the server binary. Track the
    // directory explicitly so an edited migration cannot leave a stale binary
    // validating an old checksum during `pnpm dev`.
    println!("cargo:rerun-if-changed=../../migrations");
}
