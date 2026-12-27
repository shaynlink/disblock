import { Database } from "@liliadb/wasm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DEFAULT_EDITOR_PREFS, readEditorPrefs, writeEditorPref } from "./editorPrefs.ts";
import {
  DRAFT_MAX_AGE_MS,
  type DraftRemote,
  type DraftStatus,
  DraftSync,
  type RemoteDraftState,
  type StoredDraft,
  deleteDraft,
  pruneDrafts,
  readDraft,
  resolveDrafts,
  sameWorkspace,
  writeDraft,
} from "./drafts.ts";

let db: Database;

beforeEach(async () => {
  db = await Database.open({ path: ":memory:", vfs: "memory" });
});

afterEach(async () => {
  await db.close();
});

describe("editor preferences (key/value)", () => {
  it("defaults until written, then round-trips", async () => {
    expect(await readEditorPrefs(db)).toEqual(DEFAULT_EDITOR_PREFS);
    await writeEditorPref(db, "gridSnap", false);
    await writeEditorPref(db, "favoriteBlockTypes", ["reply"]);
    await writeEditorPref(db, "blockAliases", { reply: "announce" });
    expect(await readEditorPrefs(db)).toEqual({
      gridSnap: false,
      favoriteBlockTypes: ["reply"],
      blockAliases: { reply: "announce" },
    });
  });
});

function storedDraft(step: number, changes: Partial<StoredDraft> = {}): StoredDraft {
  return {
    workspace: { blocks: { step } },
    savedAt: "2026-12-10T10:00:00.000Z",
    revision: null,
    baseVersion: null,
    pending: true,
    ...changes,
  };
}

describe("drafts (JSON documents and SQL)", () => {
  it("stores, reads and deletes a bot draft", async () => {
    const draft = storedDraft(1, { revision: "r1", pending: false });
    await writeDraft(db, "bot-a", draft);
    expect(await readDraft(db, "bot-a")).toEqual(draft);
    await deleteDraft(db, "bot-a");
    expect(await readDraft(db, "bot-a")).toBeNull();
  });

  it("treats a draft from before account drafts as never sent", async () => {
    await db.json.put("editor_drafts", "old", {
      workspace: { blocks: {} },
      savedAt: "2026-12-01T10:00:00.000Z",
    });
    expect(await readDraft(db, "old")).toMatchObject({ revision: null, pending: true });
  });

  it("prunes only drafts older than the maximum age", async () => {
    const now = new Date("2026-12-31T00:00:00Z");
    const aged = (ms: number) => ({ savedAt: new Date(now.getTime() - ms).toISOString() });
    await writeDraft(db, "stale", storedDraft(1, aged(DRAFT_MAX_AGE_MS + 1)));
    await writeDraft(db, "fresh", storedDraft(1, aged(1000)));
    expect(await pruneDrafts(db, now)).toEqual(["stale"]);
    expect(await readDraft(db, "stale")).toBeNull();
    expect(await readDraft(db, "fresh")).not.toBeNull();
  });
});

describe("choosing the draft to open", () => {
  const account = (
    step: number,
    updated_at: string,
    program_saved_at: string | null = null,
    base_version: number | null = null,
  ) => ({
    draft: { workspace: { blocks: { step } }, base_version, updated_at },
    program_saved_at,
  });
  const none = (program_saved_at: string | null = null) => ({ draft: null, program_saved_at });

  it("uses this browser's copy when the account cannot be reached", () => {
    const local = storedDraft(1);
    expect(resolveDrafts(local, null)).toEqual({ apply: local, offer: null });
  });

  it("opens the account's draft on a new device", () => {
    const { apply, offer } = resolveDrafts(null, account(2, "2026-12-10T10:00:00Z"));
    expect(apply).toMatchObject({ workspace: { blocks: { step: 2 } }, pending: false });
    expect(offer).toBeNull();
  });

  it("keeps edits made on top of the account's draft, whatever the clocks say", () => {
    const local = storedDraft(3, { revision: "2026-12-10T12:00:00Z" });
    expect(resolveDrafts(local, account(2, "2026-12-10T12:00:00Z")).apply).toBe(local);
  });

  it("follows another device once this one had sent everything", () => {
    const local = storedDraft(1, { revision: "2026-12-10T09:00:00Z", pending: false });
    const { apply, offer } = resolveDrafts(local, account(2, "2026-12-10T12:00:00Z"));
    expect(apply).toMatchObject({ workspace: { blocks: { step: 2 } } });
    expect(offer).toBeNull();
  });

  it("opens the latest of two diverged copies and offers the other", () => {
    const local = storedDraft(1, { revision: "2026-12-10T08:00:00Z" });
    const newer = resolveDrafts(local, account(2, "2026-12-10T12:00:00Z"));
    expect(newer.apply).toMatchObject({ workspace: { blocks: { step: 2 } } });
    expect(newer.offer).toBe(local);
    const older = resolveDrafts(local, account(2, "2026-12-10T09:00:00Z"));
    expect(older.apply).toBe(local);
    expect(older.offer).toMatchObject({ workspace: { blocks: { step: 2 } } });
  });

  it("only offers edits made before the program was saved elsewhere", () => {
    const local = storedDraft(1);
    expect(resolveDrafts(local, none("2026-12-09T00:00:00Z"))).toEqual({
      apply: local,
      offer: null,
    });
    expect(resolveDrafts(local, none("2026-12-11T00:00:00Z"))).toEqual({
      apply: null,
      offer: local,
    });
    const published = storedDraft(1, { revision: "2026-12-10T09:00:00Z", pending: false });
    expect(resolveDrafts(published, none())).toEqual({ apply: null, offer: null });
  });

  it("only offers a draft made from an older version of the bot", () => {
    const newer = account(2, "2026-12-10T12:00:00Z", "2026-12-10T09:00:00Z", 11);
    expect(resolveDrafts(null, newer, 11).offer).toBeNull();
    expect(resolveDrafts(null, newer, 12)).toMatchObject({
      apply: null,
      offer: { workspace: { blocks: { step: 2 } } },
    });
    // Edited since, from the version online.
    const local = storedDraft(3, { revision: "2026-12-10T12:00:00Z", baseVersion: 12 });
    expect(resolveDrafts(local, newer, 12)).toEqual({ apply: local, offer: null });
    // A draft from before versions were noted: the server dates it and the program.
    const undated = account(2, "2026-12-10T08:00:00Z", "2026-12-10T09:00:00Z");
    expect(resolveDrafts(null, undated, 12).apply).toBeNull();
  });

  it("compares blocks, not the order of their JSON keys", () => {
    expect(
      sameWorkspace(
        { schema_version: 2, blocks: { blocks: [{ type: "reply", x: 1 }] } },
        { blocks: { blocks: [{ x: 1, type: "reply" }] } },
      ),
    ).toBe(true);
    expect(sameWorkspace({ blocks: { blocks: [] } }, { blocks: { blocks: [1] } })).toBe(false);
  });
});

describe("saving a draft while editing", () => {
  function setup(botId: string, changes: Partial<DraftRemote> = {}) {
    const saves: object[] = [];
    const statuses: DraftStatus[] = [];
    const entries = new Map<string, string>();
    const remote = {
      load: vi.fn(async (): Promise<RemoteDraftState> => ({ draft: null, program_saved_at: null })),
      save: vi.fn(async (workspace: object) => {
        saves.push(workspace);
        return { updated_at: `r${saves.length}` };
      }),
      remove: vi.fn(async () => {}),
      isRetryable: () => false,
      ...changes,
    };
    const sync = new DraftSync({
      botId,
      database: () => Promise.resolve(db),
      remote,
      journal: {
        getItem: (key) => entries.get(key) ?? null,
        setItem: (key, value) => void entries.set(key, value),
        removeItem: (key) => void entries.delete(key),
      },
      onStatus: (status) => statuses.push(status),
      localDelayMs: 5,
      remoteDelayMs: 20,
    });
    return { sync, remote, saves, statuses, entries };
  }

  it("saves the last edit in both places", async () => {
    const { sync, saves, statuses } = setup("bot-b");
    sync.schedule({ blocks: { step: 1 } });
    sync.schedule({ blocks: { step: 2 } });
    await vi.waitFor(async () => {
      expect(await readDraft(db, "bot-b")).toMatchObject({
        workspace: { blocks: { step: 2 } },
        revision: "r1",
        pending: false,
      });
    });
    expect(saves).toEqual([{ blocks: { step: 2 } }]);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("never lets an in-flight write undo a later clear", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const { sync, remote, statuses } = setup("bot-c", {
      save: async () => {
        await held;
        return { updated_at: "r1" };
      },
    });
    sync.schedule({ blocks: { step: 1 } });
    await sleep(40);
    const cleared = sync.clear();
    release();
    await cleared;
    expect(remote.remove).toHaveBeenCalledOnce();
    expect(await readDraft(db, "bot-c")).toBeNull();
    expect(statuses.at(-1)).toBe("none");
  });

  it("keeps edits in this browser when the account refuses them", async () => {
    const { sync, statuses } = setup("bot-d", {
      save: async () => {
        throw new Error("offline");
      },
    });
    sync.schedule({ blocks: { step: 1 } });
    await vi.waitFor(() => expect(statuses.at(-1)).toBe("local"));
    expect(await readDraft(db, "bot-d")).toMatchObject({ pending: true });
  });

  it("sends what is missing once the connection is back", async () => {
    let online = false;
    const { sync, statuses } = setup("bot-e", {
      save: async () => {
        if (!online) {
          throw new Error("offline");
        }
        return { updated_at: "r1" };
      },
      isRetryable: () => true,
    });
    sync.schedule({ blocks: { step: 1 } });
    await vi.waitFor(() => expect(statuses.at(-1)).toBe("local"));
    online = true;
    sync.retry();
    await vi.waitFor(() => expect(statuses.at(-1)).toBe("saved"));
  });

  it("recovers the edits made just before the page closed", async () => {
    const closing = setup("bot-f", { save: () => new Promise(() => {}) });
    closing.sync.schedule({ blocks: { step: 9 } });
    closing.sync.flush(true);
    const reopened = setup("bot-f");
    for (const [key, value] of closing.entries) {
      reopened.entries.set(key, value);
    }
    const { apply } = await reopened.sync.load();
    expect(apply).toMatchObject({ workspace: { blocks: { step: 9 } }, pending: true });
  });

  it("touches nothing when the blocks were never edited", async () => {
    const { sync, remote } = setup("bot-g");
    await sync.load();
    sync.revert();
    await sleep(30);
    expect(remote.remove).not.toHaveBeenCalled();
    expect(remote.save).not.toHaveBeenCalled();
  });
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
