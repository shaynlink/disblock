import { type ReactNode, useState } from "react";
import {
  type DiscordInlineToken,
  formatDiscordTimestamp,
  parseDiscordBlocks,
  tokenizeDiscordInline,
} from "../blocks/discordFormat.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { DISCORD_MESSAGE_COPY } from "../discord/discordMessageCopy.ts";
import { cn } from "../lib/styles.ts";
import { useHydrated } from "../lib/useHydrated.ts";
import { inEachLocale, translated } from "../i18n/catalog.ts";

/** A language's texts, with the locale Discord formats `<t:…>` timestamps in. */
const inlineCopy = inEachLocale((locale) => ({
  ...translated(DISCORD_MESSAGE_COPY, "discordMessage", locale),
  dateLocale: locale === "en" ? "en-US" : LOCALE_META[locale].intl,
}));

type InlineCopy = ReturnType<typeof inlineCopy>;

const MENTION_CLASS = "rounded bg-[#5865f2]/30 px-1 py-0.5 font-medium text-[#c9d0ff]";

function SpoilerSpan({ children, copy }: { children: ReactNode; copy: InlineCopy }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setRevealed((prev) => !prev)}
      title={revealed ? copy.hideSpoiler : copy.revealSpoiler}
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

/**
 * A `<t:…>` code as Discord shows it, in the reader's own time zone and language. Prerendered
 * pages first show the moment in UTC, which reads the same on the server and in the browser,
 * then the reader's own once hydrated.
 */
function TimestampToken({ unix, style, copy }: { unix: number; style: string; copy: InlineCopy }) {
  const hydrated = useHydrated();
  // "in 5 minutes" counts from when the message was drawn, as Discord's own client does.
  const [now] = useState(() => Date.now());
  const date = new Date(unix * 1000);
  const valid = !Number.isNaN(date.getTime());
  const formatted = hydrated
    ? formatDiscordTimestamp(unix, style, now, copy.dateLocale)
    : {
        text: valid ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : `<t:${unix}>`,
        full: "",
      };
  return (
    <time
      dateTime={valid ? date.toISOString() : undefined}
      title={formatted.full || undefined}
      className="rounded bg-white/10 px-1 py-0.5 text-[0.92em] text-[#f2f3f5]"
    >
      {formatted.text}
    </time>
  );
}

function renderInline(
  tokens: DiscordInlineToken[],
  copy: InlineCopy,
  keyPrefix = "t",
): ReactNode[] {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case "text":
        return token.text;
      case "bold":
        return (
          <strong key={key} className="font-semibold text-white">
            {renderInline(token.children, copy, key)}
          </strong>
        );
      case "italic":
        return <em key={key}>{renderInline(token.children, copy, key)}</em>;
      case "underline":
        return (
          <span key={key} className="underline">
            {renderInline(token.children, copy, key)}
          </span>
        );
      case "strike":
        return (
          <s key={key} className="opacity-80">
            {renderInline(token.children, copy, key)}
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
        return (
          <SpoilerSpan key={key} copy={copy}>
            {renderInline(token.children, copy, key)}
          </SpoilerSpan>
        );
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
      case "timestamp":
        return <TimestampToken key={key} unix={token.unix} style={token.style} copy={copy} />;
      case "mention": {
        const label =
          token.kind === "channel"
            ? `#channel-${token.id.slice(-4)}`
            : token.kind === "role"
              ? `@role-${token.id.slice(-4)}`
              : `@user-${token.id.slice(-4)}`;
        return (
          <span key={key} title={`${token.kind} ID: ${token.id}`} className={MENTION_CLASS}>
            {label}
          </span>
        );
      }
      case "broadcast":
        return (
          <span key={key} className={MENTION_CLASS}>
            @{token.name}
          </span>
        );
      case "command":
        return (
          <span key={key} title={`ID: ${token.id}`} className={MENTION_CLASS}>
            /{token.name}
          </span>
        );
      case "emoji":
        return (
          <img
            key={key}
            src={`https://cdn.discordapp.com/emojis/${token.id}.${token.animated ? "gif" : "webp"}?size=48`}
            alt={`:${token.name}:`}
            title={`:${token.name}:`}
            className="inline-block size-[1.375em] align-[-0.3em] object-contain"
            referrerPolicy="no-referrer"
          />
        );
    }
  });
}

/**
 * Renders Discord Markdown, spoilers, inline/fenced code, mentions, and `<t:UNIX:style>` timestamps safely.
 */
export function DiscordText({
  text,
  inline = false,
  locale = "en",
}: {
  text: string;
  inline?: boolean;
  locale?: Locale;
}) {
  const copy = inlineCopy(locale);
  if (inline) {
    return <>{renderInline(tokenizeDiscordInline(text), copy)}</>;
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
                    {renderInline(tokenizeDiscordInline(line), copy, `q-${idx}-${lineIdx}`)}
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
                {renderInline(tokenizeDiscordInline(block.text), copy, `h-${idx}`)}
              </div>
            );
          }
          case "subtext":
            return (
              <div key={idx} className="text-[0.8em] text-[#949ba4]">
                {renderInline(tokenizeDiscordInline(block.text), copy, `s-${idx}`)}
              </div>
            );
          case "list": {
            const items = block.items.map((item, itemIdx) => (
              <li key={itemIdx}>
                {renderInline(tokenizeDiscordInline(item), copy, `l-${idx}-${itemIdx}`)}
              </li>
            ));
            return block.ordered ? (
              <ol key={idx} className="my-1 list-decimal pl-6">
                {items}
              </ol>
            ) : (
              <ul key={idx} className="my-1 list-disc pl-6">
                {items}
              </ul>
            );
          }
          case "paragraph":
            return (
              <span key={idx} className="block whitespace-pre-wrap break-words">
                {renderInline(tokenizeDiscordInline(block.text), copy, `p-${idx}`)}
              </span>
            );
        }
      })}
    </>
  );
}
