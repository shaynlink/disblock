// Dedicated worker that owns the OPFS database: synchronous access handles are only
// available off the main thread. The SDK installs its message handler on import.
import "@liliadb/wasm/worker";
