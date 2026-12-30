import type { Locale } from "../i18n/locales.ts";
import { sayIn } from "../lib/say.ts";
import registry from "../../../discord-capabilities.json";

export type CapabilityTransport = "gateway" | "interaction" | "rest" | "runtime";

export interface DiscordCapability {
  id: string;
  transport: CapabilityTransport;
  resource: string;
  event?: string;
  endpoint?: string;
  intents: string[];
  privileged: boolean;
  permissions: string[];
  limits: string;
  blocks: string[];
  data: string[];
}

export interface DiscordCapabilityRegistry {
  revision: string;
  program_version: number;
  capabilities: DiscordCapability[];
}

export const discordCapabilityRegistry = registry as DiscordCapabilityRegistry;

const capabilityByBlockType = new Map<string, DiscordCapability>();
for (const capability of discordCapabilityRegistry.capabilities) {
  for (const blockType of capability.blocks) {
    if (capabilityByBlockType.has(blockType)) {
      throw new Error(`Block ${blockType} is declared by more than one Discord capability`);
    }
    capabilityByBlockType.set(blockType, capability);
  }
}

/** Returns the official Discord surface used by a guided block, if any. */
export function getCapabilityForBlockType(blockType: string): DiscordCapability | undefined {
  return capabilityByBlockType.get(blockType);
}

export function capabilityTransportLabel(transport: CapabilityTransport, locale: Locale): string {
  const say = sayIn(locale);
  switch (transport) {
    case "gateway":
      return say("Gateway event", "Événement de la passerelle");
    case "interaction":
      return say("Interaction", "Interaction");
    case "rest":
      return say("REST action", "Action REST");
    case "runtime":
      return say("Runtime event", "Événement interne");
  }
}

/**
 * Whether a block needs Starter or above: gateway events and scheduled tasks. The
 * server applies the same rule to the triggers it saves.
 */
export function requiresPaidPlan(blockType: string): boolean {
  const transport = capabilityByBlockType.get(blockType)?.transport;
  return transport === "gateway" || transport === "runtime";
}
