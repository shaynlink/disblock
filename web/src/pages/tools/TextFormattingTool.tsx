import { use, useId, useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { DiscordMessage } from "../../components/DiscordMessageView.tsx";
import { DiscordText } from "../../components/DiscordText.tsx";
import { TOOL_INPUT, TOOL_LABEL, TOOL_PANEL, ToolLayout } from "../../components/ToolLayout.tsx";
import type { Locale } from "../../data/publicRoutes.ts";
import { loadToolsCopy } from "../../data/toolsData.ts";
import { DISCORD_LIMITS } from "../../discord/discordLimits.ts";
import { appButtonClass, cn } from "../../lib/styles.ts";

const SLUG = "discord-text-formatting";
const AVATAR = "/disblock-icon.png";

/** `/tools/discord-text-formatting`. */
export function ToolPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = use(loadToolsCopy(locale));
  const ui = copy.ui[SLUG];
  const [text, setText] = useState(ui.sample);
  const inputId = useId();
  const over = text.length > DISCORD_LIMITS.MAX_MESSAGE_LEN;

  const insert = (syntax: string) =>
    setText((current) =>
      current && !current.endsWith("\n") ? `${current}\n${syntax}` : current + syntax,
    );

  return (
    <ToolLayout locale={locale} slug={SLUG} copy={copy} signedIn={signedIn}>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className={TOOL_PANEL}>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={inputId} className={TOOL_LABEL}>
              {ui.inputLabel}
            </label>
            <span className={cn("text-xs tabular-nums", over ? "text-danger" : "text-ink-faint")}>
              {ui.length(text.length, DISCORD_LIMITS.MAX_MESSAGE_LEN)}
            </span>
          </div>
          <textarea
            id={inputId}
            rows={14}
            value={text}
            aria-invalid={over || undefined}
            aria-describedby={`${inputId}-hint`}
            onChange={(event) => setText(event.target.value)}
            spellCheck={false}
            className={cn(TOOL_INPUT, "min-h-72 resize-y font-mono text-[13px] leading-relaxed")}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p id={`${inputId}-hint`} className="text-xs text-ink-faint">
              {ui.inputHint}
            </p>
            <button
              type="button"
              onClick={() => setText(ui.sample)}
              className={appButtonClass("ghost", "sm")}
            >
              <RotateCcw aria-hidden="true" />
              {ui.reset}
            </button>
          </div>
        </div>

        <section
          aria-labelledby="formatting-preview-heading"
          className={cn(TOOL_PANEL, "lg:sticky lg:top-24")}
        >
          <h2
            id="formatting-preview-heading"
            className="font-display text-lg font-semibold text-ink"
          >
            {ui.previewHeading}
          </h2>
          <div className="mt-4 overflow-hidden rounded-lg bg-[#313338]">
            <DiscordMessage
              locale={locale}
              authorName={ui.botName}
              avatarSrc={AVATAR}
              message={{ content: text }}
            />
          </div>
        </section>
      </div>

      <section
        aria-labelledby="cheat-sheet-heading"
        className={cn(TOOL_PANEL, "mt-6 overflow-x-auto")}
      >
        <h2 id="cheat-sheet-heading" className="font-display text-lg font-semibold text-ink">
          {ui.cheatSheetHeading}
        </h2>
        <table className="mt-4 w-full min-w-[480px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-ink-faint">
              <th scope="col" className="py-2 pr-4 font-medium">
                {ui.syntaxColumn}
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                {ui.resultColumn}
              </th>
              <td className="py-2" />
            </tr>
          </thead>
          <tbody>
            {ui.cheatSheet.map((entry) => (
              <tr key={entry.name} className="border-b border-line last:border-b-0">
                <td className="py-2.5 pr-4">
                  <code className="font-mono text-xs text-ink">{entry.syntax}</code>
                </td>
                <td className="py-2.5 pr-4 text-[#dbdee1]">
                  <div className="rounded bg-[#313338] px-2 py-1">
                    <DiscordText text={entry.syntax} locale={locale} />
                  </div>
                </td>
                <td className="py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => insert(entry.syntax)}
                    aria-label={ui.insert(entry.name)}
                    className={appButtonClass("ghost", "icon")}
                  >
                    <Plus aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </ToolLayout>
  );
}
