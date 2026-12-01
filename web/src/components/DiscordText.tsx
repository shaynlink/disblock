import { type ReactNode, useState } from "react";
import {
  type DiscordInlineToken,
  formatDiscordTimestamp,
  parseDiscordBlocks,
  tokenizeDiscordInline,
} from "../blocks/discordFormat.ts";
import { cn } from "../lib/styles.ts";

function SpoilerSpan({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setRevealed((prev) => !prev)}
      title={revealed ? "Click to hide spoiler" : "Click to reveal spoiler"}
      className={cn(
        "inline cursor-pointer rounded px-1 py-0.5 text-left transition-colors",
        revealed
          ? "bg-white/10 text-[#dbdee1]"
          : "bg-[#1e1f22] text-transparent hover:bg-[#18191c]",
      )}
    >
      {children}
    </button>
  );
}

function renderInline(tokens: DiscordInlineToken[], keyPrefix = "t"): ReactNode[] {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case "text":
        return token.text;
      case "bold":
        return (
          <strong key={key} className="font-semibold text-white">
            {renderInline(token.children, key)}
          </strong>
        );
      case "italic":
        return <em key={key}>{renderInline(token.children, key)}</em>;
      case "underline":
        return (
          <span key={key} className="underline">
            {renderInline(token.children, key)}
          </span>
        );
      case "strike":
        return (
          <s key={key} className="opacity-80">
            {renderInline(token.children, key)}
          </s>
        );
      case "code":
        return (
          <code
            key={key}
            className="rounded border border-white/10 bg-[#1e1f22] px-1 py-0.5 font-mono text-[0.88em] text-[#dbdee1]"
          >
            {token.text}
          </code>
        );
      case "spoiler":
        return <SpoilerSpan key={key}>{renderInline(token.children, key)}</SpoilerSpan>;
      case "link":
        return (
          <a
            key={key}
            href={token.url}
            target="_blank"
            rel="noreferrer"
            className="text-[#00a8fc] hover:underline"
          >
            {token.label}
          </a>
        );
      case "timestamp": {
        const formatted = formatDiscordTimestamp(token.unix, token.style);
        return (
          <time
            key={key}
            dateTime={new Date(token.unix * 1000).toISOString()}
            title={formatted.full}
            className="rounded bg-white/10 px-1 py-0.5 text-[0.92em] text-[#f2f3f5]"
          >
            {formatted.text}
          </time>
        );
      }
      case "mention": {
        const label =
          token.kind === "channel"
            ? `#channel-${token.id.slice(-4)}`
            : token.kind === "role"
              ? `@role-${token.id.slice(-4)}`
              : `@user-${token.id.slice(-4)}`;
        return (
          <span
            key={key}
            title={`${token.kind} ID: ${token.id}`}
            className="rounded bg-[#5865f2]/30 px-1 py-0.5 font-medium text-[#c9d0ff]"
          >
            {label}
          </span>
        );
      }
    }
  });
}

/**
 * Renders Discord Markdown, spoilers, inline/fenced code, mentions, and `<t:UNIX:style>` timestamps safely.
 */
export function DiscordText({ text, inline = false }: { text: string; inline?: boolean }) {
  if (inline) {
    return <>{renderInline(tokenizeDiscordInline(text))}</>;
  }

  const blocks = parseDiscordBlocks(text);
  return (
    <>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case "codeblock":
            return (
              <pre
                key={idx}
                className="my-1.5 overflow-x-auto rounded border border-white/10 bg-[#1e1f22] p-2.5 font-mono text-xs leading-relaxed text-[#dbdee1]"
              >
                <code>{block.code}</code>
              </pre>
            );
          case "blockquote":
            return (
              <blockquote
                key={idx}
                className="my-1 border-l-[3px] border-[#4e5058] pl-2.5 text-[#dbdee1]"
              >
                {block.lines.map((line, lineIdx) => (
                  <div key={lineIdx}>
                    {renderInline(tokenizeDiscordInline(line), `q-${idx}-${lineIdx}`)}
                  </div>
                ))}
              </blockquote>
            );
          case "heading": {
            const cls =
              block.level === 1
                ? "mt-1.5 mb-0.5 text-base font-bold text-white"
                : block.level === 2
                  ? "mt-1 mb-0.5 text-sm font-bold text-white"
                  : "mt-1 text-xs font-bold text-white";
            return (
              <div key={idx} className={cls}>
                {renderInline(tokenizeDiscordInline(block.text), `h-${idx}`)}
              </div>
            );
          }
          case "paragraph":
            return (
              <span key={idx} className="block whitespace-pre-wrap break-words">
                {renderInline(tokenizeDiscordInline(block.text), `p-${idx}`)}
              </span>
            );
        }
      })}
    </>
  );
}
