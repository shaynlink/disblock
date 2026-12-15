import type { CSSProperties, ReactNode } from "react";
import type { ShowcaseBlock } from "../data/landingData.ts";
import { BLOCK_COLOURS, blockStyle } from "../lib/blockColours.ts";
import { cn } from "../lib/styles.ts";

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
