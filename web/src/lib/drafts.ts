import type { Database, JsonValue } from "@liliadb/wasm";

/** An unsaved editor workspace, stored as a LiliaDB JSON document per bot. */
export interface StoredDraft {
  workspace: object;
  savedAt: string;
}

const SPACE = "editor_drafts";
/** Drafts nobody came back to for this long are dropped when the editor opens. */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function parseDraft(value: JsonValue): StoredDraft | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const { workspace, savedAt } = value;
  if (!workspace || typeof workspace !== "object" || Array.isArray(workspace)) {
    return null;
  }
  return { workspace, savedAt: typeof savedAt === "string" ? savedAt : "" };
}

export async function readDraft(db: Database, botId: string): Promise<StoredDraft | null> {
  const entry = await db.json.get(SPACE, botId);
  return entry ? parseDraft(entry.value) : null;
}

export async function writeDraft(
  db: Database,
  botId: string,
  workspace: object,
  savedAt: Date,
): Promise<void> {
  // Blockly's workspace serialization is plain JSON by contract.
  const document = { workspace: workspace as JsonValue, savedAt: savedAt.toISOString() };
  await db.json.put(SPACE, botId, document);
}

export async function deleteDraft(db: Database, botId: string): Promise<void> {
  await db.json.delete(SPACE, botId);
}

/** Deletes drafts older than `maxAgeMs` in one transaction; returns the bot ids removed. */
export async function pruneDrafts(
  db: Database,
  now: Date,
  maxAgeMs: number = DRAFT_MAX_AGE_MS,
): Promise<string[]> {
  const cutoff = new Date(now.getTime() - maxAgeMs).toISOString();
  const rows = await db.sql.query<{ id: string }>(
    "SELECT id FROM lilia_json WHERE space = ? AND json_extract(value, '$.savedAt') < ?",
    [SPACE, cutoff],
  );
  const ids = rows.map((row) => row.id);
  if (ids.length > 0) {
    await db.batch(ids.map((id) => ({ model: "json_delete", space: SPACE, id }) as const));
  }
  return ids;
}

/**
 * Debounced draft autosave for one bot. Writes and deletes run one after the
 * other, so a late write can never resurrect a draft that was just cleared.
 */
export class DraftAutosave {
  private readonly database: () => Promise<Database>;
  private readonly botId: string;
  private readonly delayMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(database: () => Promise<Database>, botId: string, delayMs = 400) {
    this.database = database;
    this.botId = botId;
    this.delayMs = delayMs;
  }

  schedule(workspace: object): void {
    this.cancelTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.enqueue((db) => writeDraft(db, this.botId, workspace, new Date()));
    }, this.delayMs);
  }

  clear(): Promise<void> {
    this.cancelTimer();
    return this.enqueue((db) => deleteDraft(db, this.botId));
  }

  dispose(): void {
    this.cancelTimer();
  }

  private cancelTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private enqueue(operation: (db: Database) => Promise<void>): Promise<void> {
    this.queue = this.queue
      .then(async () => operation(await this.database()))
      .catch((error: unknown) => {
        // Losing a draft must never break editing.
        console.warn("LiliaDB: could not update the local draft.", error);
      });
    return this.queue;
  }
}
