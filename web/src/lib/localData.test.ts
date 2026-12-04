import { Database } from "@liliadb/wasm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DEFAULT_EDITOR_PREFS, readEditorPrefs, writeEditorPref } from "./editorPrefs.ts";
import {
  DRAFT_MAX_AGE_MS,
  DraftAutosave,
  deleteDraft,
  pruneDrafts,
  readDraft,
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

describe("drafts (JSON documents and SQL)", () => {
  it("stores, reads and deletes a bot draft", async () => {
    const workspace = { blocks: { languageVersion: 0, blocks: [{ type: "reply" }] } };
    await writeDraft(db, "bot-a", workspace, new Date("2026-12-01T10:00:00Z"));
    expect(await readDraft(db, "bot-a")).toEqual({
      workspace,
      savedAt: "2026-12-01T10:00:00.000Z",
    });
    await deleteDraft(db, "bot-a");
    expect(await readDraft(db, "bot-a")).toBeNull();
  });

  it("prunes only drafts older than the maximum age", async () => {
    const now = new Date("2026-12-31T00:00:00Z");
    await writeDraft(db, "stale", { blocks: {} }, new Date(now.getTime() - DRAFT_MAX_AGE_MS - 1));
    await writeDraft(db, "fresh", { blocks: {} }, new Date(now.getTime() - 1000));
    expect(await pruneDrafts(db, now)).toEqual(["stale"]);
    expect(await readDraft(db, "stale")).toBeNull();
    expect(await readDraft(db, "fresh")).not.toBeNull();
  });

  it("debounces autosave down to the last scheduled workspace", async () => {
    const autosave = new DraftAutosave(() => Promise.resolve(db), "bot-b", 20);
    autosave.schedule({ blocks: { step: 1 } });
    autosave.schedule({ blocks: { step: 2 } });
    await vi.waitFor(async () => {
      expect((await readDraft(db, "bot-b"))?.workspace).toEqual({ blocks: { step: 2 } });
    });
  });

  it("never lets an in-flight write undo a later clear", async () => {
    const slowDatabase = () =>
      new Promise<Database>((resolve) => setTimeout(() => resolve(db), 30));
    const autosave = new DraftAutosave(slowDatabase, "bot-c", 0);
    autosave.schedule({ blocks: { step: 1 } });
    await sleep(5);
    await autosave.clear();
    expect(await readDraft(db, "bot-c")).toBeNull();
  });

  it("drops a pending write on dispose", async () => {
    const autosave = new DraftAutosave(() => Promise.resolve(db), "bot-d", 10);
    autosave.schedule({ blocks: { step: 1 } });
    autosave.dispose();
    await sleep(30);
    expect(await readDraft(db, "bot-d")).toBeNull();
  });
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
