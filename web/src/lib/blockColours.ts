import type { CSSProperties } from "react";
import type { ShowcaseBlock } from "../data/landingData.ts";

/** Editor category colours, from the design system's block tokens. */
export const BLOCK_COLOURS: Record<ShowcaseBlock["kind"], string> = {
  trigger: "var(--block-trigger)",
  option: "var(--block-option)",
  action: "var(--block-action)",
  role: "var(--block-role)",
  channel: "var(--block-thread)",
  component: "var(--block-component)",
  logic: "var(--block-logic)",
  variable: "var(--block-variable)",
  flow: "var(--block-flow)",
};

/** A drawn block's colour, and the colour of the block whose tab sits in its notch. */
export function blockStyle(colour: string, above: string): CSSProperties {
  return { "--lb-colour": colour, "--lb-above": above } as CSSProperties;
}
