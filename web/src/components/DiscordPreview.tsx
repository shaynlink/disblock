import { Eye, Image as ImageIcon, LocateFixed, Lock, MessageSquare } from "lucide-react";
import { avatarUrl } from "../api.ts";
import type { ProgramMap } from "../blocks/generate.ts";
import {
  getPreviewMessages,
  messageConditionLabel,
  messageKindLabel,
  type PreviewMessage,
} from "../blocks/preview.ts";
import { type Watermark, isWatermarked } from "../blocks/watermark.ts";
import { cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Bot as BotRecord, Program } from "../types.ts";
import { DiscordMessage, type InteractivePreviewActions } from "./DiscordMessageView.tsx";

export function MessagePreview({
  message,
  bot,
  interactiveActions,
  onFocusBlock,
}: {
  message: PreviewMessage;
  bot: BotRecord;
  interactiveActions?: InteractivePreviewActions;
  onFocusBlock?: (blockId: string) => void;
}) {
  const { locale, copy } = useI18n();
  const text = copy.editor.discordPreview;
  const webhook = message.kind.startsWith("webhook");
  const header = (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-medium text-[#b5bac1]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded bg-white/10 px-1.5 py-0.5">
          {messageKindLabel(message.kind, locale)}
        </span>
        <span>{text.when(message.trigger)}</span>
        {message.condition && <span>• {messageConditionLabel(message.condition, locale)}</span>}
        {message.ephemeral && (
          <span className="inline-flex items-center gap-1 rounded bg-[#5865f2]/25 px-1.5 py-0.5 text-[#c9d0ff]">
            <Lock className="size-3" aria-hidden="true" />
            {text.onlyYou}
          </span>
        )}
      </div>
      {message.blockId && onFocusBlock && (
        <button
          type="button"
          onClick={() => onFocusBlock(message.blockId!)}
          title={text.locateTitle}
          className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-[#dbdee1] hover:bg-white/10 hover:text-white"
        >
          <LocateFixed className="size-2.5" aria-hidden="true" />
          {text.locate}
        </button>
      )}
    </div>
  );
  return (
    <DiscordMessage
      locale={locale}
      authorName={
        message.kind.startsWith("webhook (") ? message.kind.slice("webhook (".length, -1) : bot.name
      }
      avatarSrc={avatarUrl(bot.application_id, bot.avatar)}
      webhook={webhook}
      message={message}
      interactiveActions={interactiveActions}
      header={header}
    />
  );
}

export function DiscordPreview({
  bot,
  program,
  programMap,
  error,
  embedded = false,
  onFocusBlock,
  watermark = null,
  onUpgrade,
}: {
  bot: BotRecord;
  program: Program | null;
  programMap?: ProgramMap | null;
  error: string | null;
  embedded?: boolean;
  onFocusBlock?: (blockId: string) => void;
  /** The watermark the bot's plan adds to its embeds and layouts. */
  watermark?: Watermark | null;
  onUpgrade?: () => void;
}) {
  const text = useI18n().copy.editor.discordPreview;
  const messages = program ? getPreviewMessages(program, programMap, watermark) : [];
  const watermarkNote =
    watermark && !error && messages.some((message) => isWatermarked(message)) ? (
      <WatermarkNote onUpgrade={onUpgrade} />
    ) : null;

  if (embedded) {
    return (
      <section
        aria-label={text.label}
        className="flex min-h-[200px] flex-1 flex-col bg-[#313338] text-[#dbdee1]"
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PreviewMessages
            bot={bot}
            messages={messages}
            error={error}
            onFocusBlock={onFocusBlock}
          />
        </div>
        {watermarkNote}
        <p className="flex items-center gap-2 border-t border-white/10 px-4 py-2 text-[11px] text-[#949ba4]">
          <ImageIcon className="size-3.5" aria-hidden="true" />
          {text.staticFooter}
        </p>
      </section>
    );
  }

  return (
    <aside
      className={cn(
        "flex min-h-[260px] w-full flex-col bg-[#1e1f22] text-[#f2f3f5] lg:min-h-0",
        embedded ? "flex-1" : "border-t lg:w-[380px] lg:border-t-0 lg:border-l",
      )}
    >
      <header className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Eye className="size-4 text-[#b5bac1]" aria-hidden="true" />
            {text.title}
          </h4>
          <p className="mt-0.5 text-xs text-[#b5bac1]">{text.subtitle}</p>
        </div>
        {program && (
          <span className="text-xs text-[#b5bac1]">{text.messages(messages.length)}</span>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PreviewMessages bot={bot} messages={messages} error={error} onFocusBlock={onFocusBlock} />
      </div>
      {watermarkNote}
      <p className="flex items-center gap-2 border-t border-white/10 px-4 py-2.5 text-[11px] text-[#949ba4]">
        <ImageIcon className="size-3.5" aria-hidden="true" />
        {text.previewOnlyFooter}
      </p>
    </aside>
  );
}

/** Why a Free bot's layouts, and embeds without a footer, end with "Made with Disblock", and how to remove it. */
function WatermarkNote({ onUpgrade }: { onUpgrade?: () => void }) {
  const { copy } = useI18n();
  return (
    <p className="flex flex-wrap items-center gap-x-2 border-t border-white/10 px-4 py-2 text-[11px] text-[#b5bac1]">
      {copy.plans.watermarkNote}
      {onUpgrade && (
        <button
          type="button"
          onClick={onUpgrade}
          className="font-semibold text-[#00a8fc] hover:underline"
        >
          {copy.plans.removeWatermark}
        </button>
      )}
    </p>
  );
}

function PreviewMessages({
  bot,
  messages,
  error,
  onFocusBlock,
}: {
  bot: BotRecord;
  messages: PreviewMessage[];
  error: string | null;
  onFocusBlock?: (blockId: string) => void;
}) {
  const text = useI18n().copy.editor.discordPreview;
  if (error) {
    return (
      <div
        className="m-4 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100"
        role="status"
      >
        {text.incomplete} {error}
      </div>
    );
  }
  if (messages.length === 0) {
    return (
      <div className="flex min-h-48 flex-col items-center justify-center px-6 text-center text-sm text-[#b5bac1]">
        <MessageSquare className="mb-3 size-7" aria-hidden="true" />
        {text.empty}
      </div>
    );
  }
  return messages.map((message, index) => (
    <MessagePreview key={index} message={message} bot={bot} onFocusBlock={onFocusBlock} />
  ));
}
