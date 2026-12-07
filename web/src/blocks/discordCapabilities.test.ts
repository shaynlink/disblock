import { describe, expect, it } from "vite-plus/test";
import { getBlockCatalog } from "./catalog.ts";
import {
  discordCapabilityRegistry,
  getCapabilityForBlockType,
  requiresPaidPlan,
} from "./discordCapabilities.ts";

describe("Discord capability registry", () => {
  it("declares program v2 and maps every Discord block in the editor", () => {
    expect(discordCapabilityRegistry.program_version).toBe(2);
    const ids = discordCapabilityRegistry.capabilities.map((capability) => capability.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const capability of discordCapabilityRegistry.capabilities) {
      expect(capability.blocks.length).toBeGreaterThan(0);
      for (const blockType of capability.blocks) {
        expect(getBlockCatalog().some((block) => block.type === blockType)).toBe(true);
        expect(getCapabilityForBlockType(blockType)?.id).toBe(capability.id);
      }
    }
  });

  it("covers every trigger and every Discord API family in the toolbox", () => {
    const capabilityCategories = new Set([
      "Interactions",
      "Interactions · Options",
      "Gateway Events",
      "Interactions · Components",
      "API Messages",
      "API Channels & Threads",
      "API Guild & Members",
      "API Moderation",
      "API Webhooks & Events",
      "Embeds",
    ]);
    for (const block of getBlockCatalog()) {
      if (capabilityCategories.has(block.category)) {
        expect(getCapabilityForBlockType(block.type), block.type).toBeDefined();
      }
    }
  });

  it("marks gateway events and scheduled tasks as paid, never interactions or actions", () => {
    expect(requiresPaidPlan("member_join")).toBe(true);
    expect(requiresPaidPlan("message_contains")).toBe(true);
    expect(requiresPaidPlan("message_create")).toBe(true);
    expect(requiresPaidPlan("schedule")).toBe(true);
    expect(requiresPaidPlan("flow_debounce")).toBe(true);
    expect(requiresPaidPlan("slash_command")).toBe(false);
    expect(requiresPaidPlan("button_click")).toBe(false);
    expect(requiresPaidPlan("send_message")).toBe(false);
    expect(requiresPaidPlan("logic_if")).toBe(false);
  });
});
