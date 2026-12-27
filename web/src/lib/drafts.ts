import type { Database, JsonValue } from "@liliadb/wasm";

/** The working copy of a bot's blocks kept by this browser, as a LiliaDB JSON document. */
export interface StoredDraft {
  workspace: object;
  savedAt: string;
  /** The account's draft this copy was last in step with (its `updated_at`), if any. */
  revision: string | null;
  /** The bot's version the blocks were made from, when it is known. */
  baseVersion: number | null;
  /** The copy holds edits the account has not received. */
  pending: boolean;
}

/** The account's copy of the draft, as the API returns it. */
export interface RemoteDraft {
  workspace: object;
  base_version: number | null;
  updated_at: string;
}

export interface RemoteDraftState {
  draft: RemoteDraft | null;
  /** When the bot's program was last saved, from any device. */
  program_saved_at: string | null;
}

/** Where a draft is saved besides this browser: the bot owner's account. */
export interface DraftRemote {
  load(): Promise<RemoteDraftState>;
  /** `leaving`: the page is closing, the request must outlive it. */
  save(
    workspace: object,
    baseVersion: number | null,
    leaving: boolean,
  ): Promise<{ updated_at: string }>;
  remove(): Promise<void>;
  /** The same request may work later (network, server), as opposed to being refused. */
  isRetryable(error: unknown): boolean;
}

/** The synchronous storage written while a page closes, when LiliaDB may not answer in time. */
export type DraftJournal = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * - `none`: the blocks are the bot's saved program
 * - `saving`: edits are on their way
 * - `saved`: the account has every edit
 * - `local`: only this browser has the last edits
 */
export type DraftStatus = "none" | "saving" | "saved" | "local";

const SPACE = "editor_drafts";
const JOURNAL_PREFIX = "disblock.draft.";
/** Drafts nobody came back to for this long are dropped when the editor opens. */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDraft(value: unknown): StoredDraft | null {
  if (!isRecord(value) || !isRecord(value.workspace)) {
    return null;
  }
  return {
    workspace: value.workspace,
    savedAt: typeof value.savedAt === "string" ? value.savedAt : "",
    revision: typeof value.revision === "string" ? value.revision : null,
    baseVersion: typeof value.baseVersion === "number" ? value.baseVersion : null,
    // A copy from before drafts reached the account was never sent to it.
    pending: value.pending !== false,
  };
}

export async function readDraft(db: Database, botId: string): Promise<StoredDraft | null> {
  const entry = await db.json.get(SPACE, botId);
  return entry ? parseDraft(entry.value) : null;
}

export async function writeDraft(db: Database, botId: string, draft: StoredDraft): Promise<void> {
  // Blockly's workspace serialization is plain JSON by contract.
  await db.json.put(SPACE, botId, { ...draft, workspace: draft.workspace as JsonValue });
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
 * Whether two serialized workspaces hold the same blocks. The database does not keep the
 * order of JSON keys, and a saved program adds its `schema_version`.
 */
export function sameWorkspace(left: object, right: object): boolean {
  const blocks = (workspace: object) => ({ ...workspace, schema_version: undefined });
  return sameJson(blocks(left), blocks(right));
}

function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, i) => sameJson(item, right[i]));
  }
  if (!isRecord(left) || !isRecord(right)) {
    return false;
  }
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => sameJson(left[key], right[key]));
}

/** What to do with the drafts found when the editor opens. */
export interface DraftResolution {
  /** The working copy to open. */
  apply: StoredDraft | null;
  /** Another copy that diverged from what is opened, for its owner to choose. */
  offer: StoredDraft | null;
}

/**
 * Picks the copy to open between this browser's and the account's.
 *
 * Clocks of two devices cannot be compared, so revisions decide whenever they can: a local copy
 * last in step with the account's current draft is that draft, plus any edit made since.
 *
 * A copy made from an older version than `latestVersion` is only offered: another device, the API
 * or an assistant saved the bot since, and the copy does not have those changes.
 */
export function resolveDrafts(
  local: StoredDraft | null,
  remote: RemoteDraftState | null,
  latestVersion: number | null = null,
): DraftResolution {
  const found = chooseDraft(local, remote);
  return found.apply && isOutdated(found.apply, remote, latestVersion)
    ? { apply: null, offer: found.apply }
    : found;
}

function isOutdated(
  draft: StoredDraft,
  remote: RemoteDraftState | null,
  latestVersion: number | null,
): boolean {
  if (draft.baseVersion !== null && latestVersion !== null) {
    return draft.baseVersion < latestVersion;
  }
  // The server's clock dates both the account's draft and the program.
  return (
    remote?.draft?.updated_at === draft.revision &&
    isAfter(remote?.program_saved_at ?? null, draft.revision)
  );
}

function chooseDraft(local: StoredDraft | null, remote: RemoteDraftState | null): DraftResolution {
  // Offline, this browser's copy is all there is.
  if (!remote) {
    return { apply: local, offer: null };
  }
  const account: StoredDraft | null = remote.draft && {
    workspace: remote.draft.workspace,
    savedAt: remote.draft.updated_at,
    revision: remote.draft.updated_at,
    baseVersion: remote.draft.base_version,
    pending: false,
  };
  if (!local || (!local.pending && local.revision !== account?.revision)) {
    return { apply: account, offer: null };
  }
  if (account) {
    if (local.revision === account.revision) {
      return { apply: local, offer: null };
    }
    if (sameWorkspace(local.workspace, account.workspace)) {
      return { apply: account, offer: null };
    }
    return isAfter(local.savedAt, account.savedAt)
      ? { apply: local, offer: account }
      : { apply: account, offer: local };
  }
  // The draft this copy extended is gone, or the program was saved after these edits:
  // opening them over it unasked could undo newer work.
  const superseded = local.revision !== null || isAfter(remote.program_saved_at, local.savedAt);
  return superseded ? { apply: null, offer: local } : { apply: local, offer: null };
}

function isAfter(left: string | null, right: string | null): boolean {
  return Date.parse(left ?? "") > Date.parse(right ?? "");
}

interface Edit {
  workspace: object;
  savedAt: string;
  baseVersion: number | null;
}

export interface DraftSyncOptions {
  botId: string;
  database: () => Promise<Database>;
  remote: DraftRemote;
  journal: DraftJournal | null;
  onStatus: (status: DraftStatus) => void;
  localDelayMs?: number;
  remoteDelayMs?: number;
}

/**
 * Keeps one bot's draft saved while its blocks are edited: in this browser within a fraction
 * of a second, then in the account. Each side applies its writes and deletes one after the
 * other, so a late write never brings back a draft that was just cleared.
 */
export class DraftSync {
  private readonly options: Required<DraftSyncOptions>;
  private latest: Edit | null = null;
  private base: number | null = null;
  /** The last edit the account confirmed. */
  private synced: Edit | null = null;
  private revision: string | null = null;
  /** A copy may exist in the account, so clearing has something to delete there. */
  private remoteExists = false;
  private localExists = false;
  private localTimer: ReturnType<typeof setTimeout> | null = null;
  private remoteTimer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private localQueue: Promise<void> = Promise.resolve();
  private remoteQueue: Promise<void> = Promise.resolve();

  constructor(options: DraftSyncOptions) {
    this.options = { localDelayMs: 300, remoteDelayMs: 1500, ...options };
  }

  /** Reads both copies. Runs before any write scheduled meanwhile. */
  async load(): Promise<DraftResolution> {
    const { botId, database, journal, remote } = this.options;
    let stored: StoredDraft | null = null;
    let account: RemoteDraftState | null = null;
    const closing = readJournal(journal, botId);
    this.enqueueLocal(async () => {
      const db = await database();
      await pruneDrafts(db, new Date());
      stored = await readDraft(db, botId);
    });
    this.enqueueRemote(async () => {
      account = await remote.load().catch((error: unknown) => {
        console.warn("Could not read the draft saved in the account.", error);
        return null;
      });
    });
    await Promise.all([this.localQueue, this.remoteQueue]);
    const local = newest(stored, closing);
    const found = account as RemoteDraftState | null;
    this.localExists ||= local !== null;
    // Unreachable: a draft may be there, and clearing must then remove it.
    this.remoteExists ||= found ? found.draft !== null : true;
    this.revision ??= found?.draft?.updated_at ?? local?.revision ?? null;
    return resolveDrafts(local, found, this.base);
  }

  /** The bot's version the blocks on screen are made from, or were saved as. */
  get baseVersion(): number | null {
    return this.base;
  }

  startFrom(version: number | null): void {
    this.base = version;
  }

  /** There is a draft in progress. */
  get edited(): boolean {
    return this.latest !== null;
  }

  /** The editor opened `draft`: from now on it is the latest edit. */
  adopt(draft: StoredDraft): void {
    this.latest = {
      workspace: draft.workspace,
      savedAt: draft.savedAt,
      baseVersion: draft.baseVersion,
    };
    if (draft.pending) {
      this.options.onStatus("saving");
      this.startTimers();
      return;
    }
    this.synced = this.latest;
    this.options.onStatus("saved");
  }

  schedule(workspace: object): void {
    this.latest = {
      workspace,
      savedAt: new Date().toISOString(),
      baseVersion: this.base,
    };
    this.options.onStatus("saving");
    this.startTimers();
  }

  /** Edits were undone back to the bot's program: drops the draft they made, if any. */
  revert(): void {
    if (this.latest) {
      void this.clear();
    }
  }

  /** The blocks are the bot's program: nothing is left to keep. */
  clear(): Promise<void> {
    this.stopTimers();
    this.latest = null;
    this.synced = null;
    this.options.onStatus("none");
    clearJournal(this.options.journal, this.options.botId);
    if (this.localExists) {
      this.localExists = false;
      this.enqueueLocal(async () => deleteDraft(await this.options.database(), this.options.botId));
    }
    this.pushRemote(false);
    return Promise.all([this.localQueue, this.remoteQueue]).then(() => undefined);
  }

  /** Writes what is waiting right away. `leaving` when the page is closing. */
  flush(leaving = false): void {
    if (this.latest && this.latest !== this.synced) {
      writeJournal(this.options.journal, this.options.botId, this.document(this.latest));
    }
    if (this.localTimer !== null) {
      clearTimeout(this.localTimer);
      this.localTimer = null;
      this.pushLocal();
    }
    if (this.remoteTimer !== null) {
      clearTimeout(this.remoteTimer);
      this.remoteTimer = null;
      this.pushRemote(leaving);
    }
  }

  /** The connection is back: sends what the account is missing. */
  retry(): void {
    if (this.failures > 0) {
      this.stopRemoteTimer();
      this.pushRemote(false);
    }
  }

  // Timers are not pushed back by further edits: a long burst of typing is saved as it goes.
  private startTimers(): void {
    this.localTimer ??= setTimeout(() => {
      this.localTimer = null;
      this.pushLocal();
    }, this.options.localDelayMs);
    if (this.failures > 0) {
      this.stopRemoteTimer();
      this.failures = 0;
    }
    this.remoteTimer ??= setTimeout(() => {
      this.remoteTimer = null;
      this.pushRemote(false);
    }, this.options.remoteDelayMs);
  }

  private stopTimers(): void {
    if (this.localTimer !== null) {
      clearTimeout(this.localTimer);
      this.localTimer = null;
    }
    this.stopRemoteTimer();
  }

  private stopRemoteTimer(): void {
    if (this.remoteTimer !== null) {
      clearTimeout(this.remoteTimer);
      this.remoteTimer = null;
    }
  }

  private document(edit: Edit): StoredDraft {
    return { ...edit, revision: this.revision, pending: edit !== this.synced };
  }

  private pushLocal(): void {
    this.enqueueLocal(async () => {
      const db = await this.options.database();
      if (this.latest) {
        this.localExists = true;
        await writeDraft(db, this.options.botId, this.document(this.latest));
      }
    });
  }

  private pushRemote(leaving: boolean): void {
    this.enqueueRemote(async () => {
      const edit = this.latest;
      if (edit ? edit === this.synced : !this.remoteExists) {
        return;
      }
      try {
        if (edit) {
          // Set first: a request that fails on the way back may still have been applied.
          this.remoteExists = true;
          const { updated_at } = await this.options.remote.save(
            edit.workspace,
            edit.baseVersion,
            leaving,
          );
          this.revision = updated_at;
          this.remoteSaved(edit);
        } else {
          await this.options.remote.remove();
          this.remoteExists = false;
          this.revision = null;
        }
        this.failures = 0;
      } catch (error) {
        this.remoteFailed(error);
      }
    });
  }

  private remoteSaved(edit: Edit): void {
    if (this.latest === null) {
      return;
    }
    this.synced = edit;
    this.pushLocal();
    if (this.latest === edit) {
      clearJournal(this.options.journal, this.options.botId);
      this.options.onStatus("saved");
    }
  }

  private remoteFailed(error: unknown): void {
    console.warn("Could not save the draft in the account.", error);
    if (this.latest) {
      this.options.onStatus("local");
    }
    if (!this.options.remote.isRetryable(error)) {
      return;
    }
    const delay = RETRY_DELAYS_MS[Math.min(this.failures, RETRY_DELAYS_MS.length - 1)];
    this.failures += 1;
    this.remoteTimer ??= setTimeout(() => {
      this.remoteTimer = null;
      this.pushRemote(false);
    }, delay);
  }

  private enqueueLocal(operation: () => Promise<void>): void {
    this.localQueue = this.localQueue.then(operation).catch((error: unknown) => {
      // Losing a draft must never break editing.
      console.warn("LiliaDB: could not update the local draft.", error);
    });
  }

  private enqueueRemote(operation: () => Promise<void>): void {
    this.remoteQueue = this.remoteQueue.then(operation);
  }
}

function newest(left: StoredDraft | null, right: StoredDraft | null): StoredDraft | null {
  if (!left || !right) {
    return left ?? right;
  }
  return isAfter(right.savedAt, left.savedAt) ? right : left;
}

function readJournal(journal: DraftJournal | null, botId: string): StoredDraft | null {
  try {
    const value = journal?.getItem(JOURNAL_PREFIX + botId);
    return value ? parseDraft(JSON.parse(value)) : null;
  } catch {
    return null;
  }
}

function writeJournal(journal: DraftJournal | null, botId: string, draft: StoredDraft): void {
  try {
    journal?.setItem(JOURNAL_PREFIX + botId, JSON.stringify(draft));
  } catch (error) {
    // Storage is full or blocked; the two other copies remain.
    console.warn("Could not keep the closing copy of the draft.", error);
  }
}

function clearJournal(journal: DraftJournal | null, botId: string): void {
  try {
    journal?.removeItem(JOURNAL_PREFIX + botId);
  } catch {
    // Blocked storage holds no copy either.
  }
}
