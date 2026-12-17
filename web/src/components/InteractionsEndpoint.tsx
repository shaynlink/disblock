import { useState } from "react";
import { Check, CheckCircle2, Copy, ExternalLink, Loader2 } from "lucide-react";
import { developerPortalUrl, interactionEndpointUrl } from "../api.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Bot } from "../types.ts";
import { Tag } from "./Tag.tsx";
import { Button } from "./ui.tsx";

/** Whether Discord has reached the bot's Interactions Endpoint URL yet. */
export function InteractionsStatusTag({ bot }: { bot: Pick<Bot, "interactions_verified_at"> }) {
  const { copy } = useI18n();
  return bot.interactions_verified_at ? (
    <Tag tone="accent">
      <CheckCircle2 />
      {copy.settings.interactionsVerified}
    </Tag>
  ) : (
    <Tag tone="neutral">
      <Loader2 className="animate-spin" />
      {copy.settings.interactionsWaiting}
    </Tag>
  );
}

/**
 * The URL to paste into the Discord Developer Portal, and how to do it:
 * Discord sends every slash command, component and modal there.
 */
export function InteractionsEndpoint({ bot }: { bot: Pick<Bot, "id" | "application_id"> }) {
  const { copy } = useI18n();
  const [copied, setCopied] = useState(false);
  const endpoint = interactionEndpointUrl(bot.id);

  const copyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(endpoint);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts.
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-1.5">
        <span className="text-xs font-medium text-ink-muted">
          {copy.settings.interactionsEndpointLabel}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-[1_1_200px] rounded-xs bg-surface-3 px-2 py-1.5 font-mono text-xs break-all text-ink">
            {endpoint}
          </code>
          <Button type="button" variant="outline" size="sm" onClick={copyEndpoint}>
            {copied ? <Check className="size-3.5 text-spark-ink" /> : <Copy className="size-3.5" />}
            {copied ? copy.settings.copied : copy.settings.copyEndpoint}
          </Button>
        </div>
      </div>
      <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-muted">
        <li>
          {copy.settings.interactionsStepOne}{" "}
          <a
            href={developerPortalUrl(bot.application_id)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-ink underline-offset-4 hover:underline"
          >
            {copy.settings.openDeveloperPortal}
            <ExternalLink className="size-3" />
          </a>
        </li>
        <li>{copy.settings.interactionsStepTwo}</li>
        <li>{copy.settings.interactionsStepThree}</li>
      </ol>
    </div>
  );
}
