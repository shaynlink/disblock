import type { Database } from "@liliadb/wasm";

/** Editor preferences, stored in the LiliaDB key/value model. */
export interface EditorPrefs {
  gridSnap: boolean;
}

/** The canvas follows the app theme (Night or Day), so only grid snapping is stored here. */
export const DEFAULT_EDITOR_PREFS: EditorPrefs = { gridSnap: true };

const NAMESPACE = "editor_prefs";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function readValue(db: Database, key: keyof EditorPrefs): Promise<unknown> {
  const entry = await db.kv.get(NAMESPACE, encoder.encode(key));
  if (!entry) {
    return undefined;
  }
  try {
    return JSON.parse(decoder.decode(entry.value)) as unknown;
  } catch {
    return undefined;
  }
}

export async function readEditorPrefs(db: Database): Promise<EditorPrefs> {
  const gridSnap = await readValue(db, "gridSnap");
  return {
    gridSnap: typeof gridSnap === "boolean" ? gridSnap : DEFAULT_EDITOR_PREFS.gridSnap,
  };
}

export async function writeEditorPref<K extends keyof EditorPrefs>(
  db: Database,
  key: K,
  value: EditorPrefs[K],
): Promise<void> {
  await db.kv.set(NAMESPACE, encoder.encode(key), encoder.encode(JSON.stringify(value)));
}
