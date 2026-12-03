import { type CSSProperties, type KeyboardEvent, type ReactNode, useId, useState } from "react";
import { Blocks, MessageSquare } from "lucide-react";
import type { LandingCopy, ShowcaseBlock } from "../data/landingData.ts";
import { cn } from "../lib/styles.ts";
import { LogoMark } from "./Logo.tsx";

/** Editor category colours, from the design system's block tokens. */
const BLOCK_COLOURS: Record<ShowcaseBlock["kind"], string> = {
  trigger: "var(--block-trigger)",
  option: "var(--block-option)",
  action: "var(--block-action)",
  role: "var(--block-role)",
  logic: "var(--block-logic)",
  variable: "var(--block-variable)",
  flow: "var(--block-flow)",
};

interface BlockNode {
  block: ShowcaseBlock;
  children: BlockNode[];
}

/** Turns the flat, indented list of the landing copy into the nesting the editor would show. */
function nestBlocks(blocks: readonly ShowcaseBlock[]): BlockNode[] {
  const roots: BlockNode[] = [];
  const path: BlockNode[] = [];
  for (const block of blocks) {
    const depth = Math.min(block.indent ?? 0, path.length);
    const node: BlockNode = { block, children: [] };
    path.length = depth;
    const parent = path[depth - 1];
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
    path.push(node);
  }
  return roots;
}

function blockStyle(colour: string, above: string): CSSProperties {
  return { "--lb-colour": colour, "--lb-above": above } as CSSProperties;
}

function BlockStack({ nodes, above }: { nodes: BlockNode[]; above: string }) {
  return (
    <div className="flex flex-col">
      {nodes.map((node, index) => {
        const colour = BLOCK_COLOURS[node.block.kind];
        const previous = nodes[index - 1];
        const blockAbove = previous ? BLOCK_COLOURS[previous.block.kind] : above;
        const isHat = node.block.kind === "trigger";
        const hasChildren = node.children.length > 0;
        return (
          <div
            key={`${node.block.label}-${index}`}
            className={cn("lb", isHat ? "lb-hat" : "lb-notched", hasChildren && "lb-c")}
            style={blockStyle(colour, blockAbove)}
          >
            <div className="lb-head">
              <span>{node.block.label}</span>
              <span className="lb-field">{node.block.detail}</span>
            </div>
            {hasChildren && (
              <>
                <div className="lb-mouth">
                  <div className="lb-arm" />
                  <div className="lb-inner">
                    <BlockStack nodes={node.children} above={colour} />
                  </div>
                </div>
                <div className="lb-foot" />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A stack of example blocks, nested by their indent like the editor draws them. */
export function BlockFigure({ blocks }: { blocks: readonly ShowcaseBlock[] }) {
  return <BlockStack nodes={nestBlocks(blocks)} above="transparent" />;
}

/** A single notched block, as used for the capability headers. */
export function SoloBlock({
  colour,
  above,
  children,
}: {
  colour: string;
  above: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <div className="lb lb-notched" style={blockStyle(colour, above)}>
        <div className="lb-head">{children}</div>
      </div>
    </div>
  );
}

/**
 * A block named inside running text, at text size: notched like a stack block, or with the
 * rounded cap of a trigger, in its editor category colour.
 */
export function InlineBlock({
  kind,
  children,
}: {
  kind: ShowcaseBlock["kind"];
  children: ReactNode;
}) {
  return (
    <span
      className={cn("lb-chip", kind === "trigger" && "lb-chip-hat")}
      style={{ "--lb-colour": BLOCK_COLOURS[kind] } as CSSProperties}
    >
      <span className="lb-chip-body">{children}</span>
    </span>
  );
}

/**
 * The hero's product window: a block workspace on the left and the reply members see in
 * Discord on the right, for each example workflow.
 */
export function LandingShowcase({ copy }: { copy: LandingCopy["showcase"] }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const baseId = useId();
  const examples = copy.examples;
  const active = examples[selectedIndex] ?? examples[0];

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null;
    if (event.key === "ArrowRight") {
      next = (index + 1) % examples.length;
    } else if (event.key === "ArrowLeft") {
      next = (index - 1 + examples.length) % examples.length;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = examples.length - 1;
    }
    if (next === null) {
      return;
    }
    event.preventDefault();
    setSelectedIndex(next);
    document.getElementById(`${baseId}-tab-${examples[next]?.id}`)?.focus();
  };

  if (!active) {
    return null;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line-strong bg-surface-1 shadow-pop">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-2.5 text-[13px] font-semibold text-ink">
          <LogoMark size={22} />
          <span>{copy.eyebrow}</span>
        </div>
        <div
          role="tablist"
          aria-label={copy.tabListLabel}
          className="inline-flex flex-wrap gap-0.5 rounded-md border border-line bg-surface-0 p-0.5"
        >
          {examples.map((example, index) => {
            const selected = index === selectedIndex;
            return (
              <button
                key={example.id}
                type="button"
                role="tab"
                id={`${baseId}-tab-${example.id}`}
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${example.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setSelectedIndex(index)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                className={cn(
                  "h-7 cursor-pointer rounded-sm px-3 text-xs font-medium transition-colors",
                  selected ? "bg-surface-3 text-ink shadow-raise" : "text-ink-muted hover:text-ink",
                )}
              >
                {example.tabLabel}
              </button>
            );
          })}
        </div>
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-panel-${active.id}`}
        aria-labelledby={`${baseId}-tab-${active.id}`}
        tabIndex={0}
        className="grid lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]"
      >
        <div className="lb-canvas min-h-[320px] border-b border-line p-5 sm:p-7 lg:border-r lg:border-b-0">
          <p className="mb-5 flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
            <Blocks className="size-3.5" aria-hidden="true" />
            {copy.editorTitle}
          </p>
          <BlockFigure blocks={active.blocks} />
          <p className="mt-8 max-w-md text-[13px] leading-5 text-ink-muted">{active.summary}</p>
        </div>

        <div className="flex flex-col bg-[#313338] text-[#dbdee1]">
          <p className="flex items-center gap-2 border-b border-white/10 px-4 py-3 text-[11px] font-semibold tracking-[0.08em] text-[#b5bac1] uppercase">
            <MessageSquare className="size-3.5" aria-hidden="true" />
            {copy.previewTitle}
          </p>
          <div className="flex flex-1 flex-col gap-4 px-4 py-5 text-sm">
            <div className="flex items-start gap-3">
              <span
                className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-[#4e5058] text-xs font-semibold text-white"
                aria-hidden="true"
              >
                {active.discordUser.replace("@", "").slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-[#f2f3f5]">
                  {active.discordUser.replace("@", "")}
                </p>
                <p className="mt-0.5 leading-snug">{active.discordCommandOrEvent}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <LogoMark size={36} className="mt-0.5 rounded-full" />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5">
                  <span className="font-semibold text-[#f2f3f5]">{active.discordBotName}</span>
                  <span className="rounded-[3px] bg-[#5865f2] px-1 py-px text-[10px] font-bold text-white">
                    APP
                  </span>
                </p>
                <p className="mt-0.5 leading-snug">{active.discordReply}</p>
              </div>
            </div>
          </div>
          <p className="border-t border-white/10 px-4 py-3 text-xs text-[#949ba4]">
            {active.discordNote}
          </p>
        </div>
      </div>
    </div>
  );
}
