import { Database } from "@liliadb/wasm";
import wasmUrl from "@liliadb/wasm/pkg/lilia_wasm_bg.wasm?url";
import workerUrl from "./localStore.worker.ts?worker&url";

/** The browser's LiliaDB database, holding editor preferences, drafts and search indexes. */
export interface LocalStore {
  db: Database;
  /** False when the data only lives in memory for this tab (no OPFS, or another tab owns it). */
  persistent: boolean;
}

const DATABASE_PATH = "disblock.lilia";

let opening: Promise<LocalStore> | null = null;

/** Opens the local database once per tab and shares it between callers. */
export function localStore(): Promise<LocalStore> {
  opening ??= openLocalStore();
  return opening;
}

function opfsAvailable(): boolean {
  return (
    typeof Worker !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.storage?.getDirectory === "function"
  );
}

async function openLocalStore(): Promise<LocalStore> {
  // Compiled once on the main thread: a WebAssembly.Module can be posted to the worker.
  const wasmModule = await WebAssembly.compileStreaming(fetch(wasmUrl));
  if (opfsAvailable()) {
    try {
      const db = await Database.open({
        path: DATABASE_PATH,
        vfs: "opfs",
        durability: "balanced",
        wasmModule,
        worker: workerUrl,
      });
      return { db, persistent: true };
    } catch (error) {
      // The OPFS pool is exclusive: a second tab of the editor cannot open it.
      console.warn("LiliaDB: persistent storage unavailable, using memory for this tab.", error);
    }
  }
  const db = await Database.open({ path: ":memory:", vfs: "memory", wasmModule });
  return { db, persistent: false };
}
