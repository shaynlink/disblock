import type { Database } from "@liliadb/wasm";

/** Editor preferences, stored in the LiliaDB key/value model. */
export interface EditorPrefs {
  gridSnap: boolean;
  /** Block types pinned by the author in the palette and inspector. */
  favoriteBlockTypes: string[];
  /** Personal display names for block types; the underlying program schema is unchanged. */
  blockAliases: Record<string, string>;
}

/** Editor-only conveniences; none of these fields are sent with a bot program. */
export const DEFAULT_EDITOR_PREFS: EditorPrefs = {
  gridSnap: true,
  favoriteBlockTypes: [],
  blockAliases: {},
};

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
  const favoriteBlockTypes = await readValue(db, "favoriteBlockTypes");
  const blockAliases = await readValue(db, "blockAliases");
  return {
    gridSnap: typeof gridSnap === "boolean" ? gridSnap : DEFAULT_EDITOR_PREFS.gridSnap,
    favoriteBlockTypes: Array.isArray(favoriteBlockTypes)
      ? favoriteBlockTypes.filter((entry): entry is string => typeof entry === "string")
      : DEFAULT_EDITOR_PREFS.favoriteBlockTypes,
    blockAliases:
      blockAliases && typeof blockAliases === "object" && !Array.isArray(blockAliases)
        ? Object.fromEntries(
            Object.entries(blockAliases).filter(
              (entry): entry is [string, string] =>
                typeof entry[0] === "string" && typeof entry[1] === "string",
            ),
          )
        : DEFAULT_EDITOR_PREFS.blockAliases,
  };
}

export async function writeEditorPref<K extends keyof EditorPrefs>(
  db: Database,
  key: K,
  value: EditorPrefs[K],
): Promise<void> {
  await db.kv.set(NAMESPACE, encoder.encode(key), encoder.encode(JSON.stringify(value)));
}
