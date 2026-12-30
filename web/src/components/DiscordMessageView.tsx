import { lazy, type ReactNode, Suspense, useState } from "react";
import { ChevronDown, FileText, Vote } from "lucide-react";
import { type PreviewAttachment, type PreviewMessage, previewText } from "../blocks/preview.ts";
import { WATERMARK_ICON_PATH } from "../blocks/watermark.ts";
import type { DrawnCanvas } from "../canvas/resolve.ts";
import type { Locale } from "../i18n/locales.ts";
import { DISCORD_MESSAGE_COPY, type DiscordMessageCopy } from "../discord/discordMessageCopy.ts";
import { cn } from "../lib/styles.ts";
import type { ButtonSpec, ComponentRow, Embed, ModalInputSpec, PollSpec } from "../types.ts";
import { DiscordText } from "./DiscordText.tsx";
import { translated } from "../i18n/catalog.ts";

const CanvasSvg = lazy(() =>
  import("./canvas/CanvasSvg.tsx").then((mod) => ({ default: mod.CanvasSvg })),
);

/*
 * A Discord message drawn as Discord shows it: author, text, embeds, poll, files,
 * components and modal. The editor's preview and simulator and the public tools share it, so
 * it depends on nothing of the editor.
 */

const BUTTON_STYLES: Record<Extract<ButtonSpec, { type: "action" }>["style"], string> = {
  primary: "bg-[#5865f2] hover:bg-[#4752c4]",
  secondary: "bg-[#4e5058] hover:bg-[#6d6f78]",
  success: "bg-[#248046] hover:bg-[#1a6334]",
  danger: "bg-[#da373c] hover:bg-[#a12828]",
};

export interface InteractivePreviewActions {
  onButtonClick?: (customId: string) => void;
  onSelectOption?: (customId: string, value: string) => void;
  onModalSubmit?: (modalId: string, values: Record<string, string>) => void;
}

/** What a message shows, whatever sends it. */
export type DiscordMessageBody = Pick<
  PreviewMessage,
  "content" | "embeds" | "poll" | "attachments" | "components" | "modal"
>;

function safeImageUrl(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function embedColour(value: string | undefined): string | undefined {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
}

/**
 * The small round icon next to an embed's author or footer, as Discord shows
 * it. A path on this site is the Disblock icon of the watermark.
 */
function EmbedIcon({ url }: { url: string | undefined }) {
  const src = url === WATERMARK_ICON_PATH ? url : safeImageUrl(url);
  return src ? (
    <img
      src={src}
      alt=""
      loading="lazy"
      className="size-5 shrink-0 rounded-full"
      referrerPolicy="no-referrer"
    />
  ) : null;
}

function EmbedTitle({ embed, locale }: { embed: Embed; locale: Locale }) {
  const title = <DiscordText text={previewText(embed.title ?? "")} inline locale={locale} />;
  const url = safeImageUrl(embed.url);
  return (
    <p className="font-semibold text-white">
      {url ? (
        <a href={url} className="text-[#00a8fc] hover:underline" rel="nofollow noreferrer">
          {title}
        </a>
      ) : (
        title
      )}
    </p>
  );
}

function EmbedPreview({
  embed,
  image,
  copy,
  locale,
}: {
  embed: Embed;
  /** The canvas it shows in place of its own image. */
  image?: DrawnCanvas;
  copy: DiscordMessageCopy;
  locale: Locale;
}) {
  const thumbnailUrl = safeImageUrl(embed.thumbnail_url);
  const imageUrl = image ? undefined : safeImageUrl(embed.image_url);
  const colour = embedColour(embed.color);

  return (
    <div
      className="mt-2.5 max-w-full rounded border-l-4 border-white/20 bg-[#2b2d31] p-3 text-sm text-[#dbdee1]"
      style={colour ? { borderLeftColor: colour } : undefined}
    >
      {embed.author && (
        <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-white">
          <EmbedIcon url={embed.author.icon_url} />
          {previewText(embed.author.name)}
        </div>
      )}
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          {embed.title && <EmbedTitle embed={embed} locale={locale} />}
          {embed.description && (
            <div className="mt-1 text-xs leading-relaxed text-[#dbdee1]">
              <DiscordText text={previewText(embed.description)} locale={locale} />
            </div>
          )}
          {embed.fields.length > 0 && (
            <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {embed.fields.map((field, index) => (
                <div
                  key={`${field.name}-${index}`}
                  className={field.inline ? undefined : "sm:col-span-2"}
                >
                  <dt className="text-xs font-semibold text-white">
                    <DiscordText text={previewText(field.name)} inline locale={locale} />
                  </dt>
                  <dd className="mt-0.5 text-xs text-[#dbdee1]">
                    <DiscordText text={previewText(field.value)} locale={locale} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {thumbnailUrl && (
          <img
            src={thumbnailUrl}
            loading="lazy"
            alt={copy.thumbnailAlt}
            className="size-16 shrink-0 rounded object-cover"
            referrerPolicy="no-referrer"
          />
        )}
      </div>
      {imageUrl && (
        <img
          src={imageUrl}
          loading="lazy"
          alt={copy.imageAlt}
          className="mt-3 max-h-48 w-full rounded object-cover"
          referrerPolicy="no-referrer"
        />
      )}
      {image && <CanvasImage canvas={image} className="mt-3" />}
      {(embed.footer || embed.timestamp) && (
        <p className="mt-3 flex items-center gap-2 text-[11px] text-[#b5bac1]">
          <EmbedIcon url={embed.footer?.icon_url} />
          <span>
            {embed.footer ? previewText(embed.footer.text) : ""}
            {embed.footer && embed.timestamp ? " • " : ""}
            {embed.timestamp ? copy.timestamp : ""}
          </span>
        </p>
      )}
    </div>
  );
}

function ButtonPreview({
  button,
  copy,
  onButtonClick,
}: {
  button: ButtonSpec;
  copy: DiscordMessageCopy;
  onButtonClick?: (customId: string) => void;
}) {
  const label = [button.emoji, button.label].filter(Boolean).join(" ") || copy.buttonFallback;
  if (onButtonClick && button.type === "action" && !button.disabled) {
    return (
      <button
        type="button"
        onClick={() => onButtonClick(button.id)}
        title={copy.simulateClick(button.id)}
        className={cn(
          "inline-flex min-h-8 cursor-pointer items-center rounded px-3 py-1.5 text-xs font-medium text-white ring-1 ring-white/15 transition hover:brightness-110",
          BUTTON_STYLES[button.style],
        )}
      >
        {previewText(label)}
      </button>
    );
  }
  return (
    <span
      aria-label={copy.previewOnly(label)}
      className={cn(
        "inline-flex min-h-8 items-center rounded px-3 py-1.5 text-xs font-medium text-white",
        button.disabled ? "cursor-not-allowed opacity-40" : "cursor-default",
        button.type === "action" ? BUTTON_STYLES[button.style] : "bg-[#4e5058]",
      )}
    >
      {previewText(label)}
    </span>
  );
}

function selectPlaceholder(row: ComponentRow, copy: DiscordMessageCopy): string {
  if (row.type === "buttons") {
    return copy.selectOption;
  }
  if (row.placeholder) {
    return row.placeholder;
  }
  if (row.type === "entity_select_menu" && row.kind in copy.entityPlaceholders) {
    return copy.entityPlaceholders[row.kind as keyof DiscordMessageCopy["entityPlaceholders"]];
  }
  return copy.selectOption;
}

export function ComponentsPreview({
  components,
  copy,
  interactiveActions,
}: {
  components: ComponentRow[];
  copy: DiscordMessageCopy;
  interactiveActions?: InteractivePreviewActions;
}) {
  return (
    <div className="mt-2 flex flex-col items-start gap-1.5">
      {components.map((row, index) =>
        row.type === "buttons" ? (
          <div key={index} className="flex flex-wrap gap-1.5">
            {row.buttons.map((button, buttonIndex) => (
              <ButtonPreview
                key={`${button.type}-${buttonIndex}`}
                button={button}
                copy={copy}
                onButtonClick={interactiveActions?.onButtonClick}
              />
            ))}
          </div>
        ) : row.type === "select_menu" && interactiveActions?.onSelectOption && !row.disabled ? (
          <select
            key={index}
            aria-label={copy.simulateSelect(row.id)}
            defaultValue=""
            onChange={(event) => {
              if (event.target.value) {
                interactiveActions.onSelectOption?.(row.id, event.target.value);
                event.target.value = "";
              }
            }}
            data-theme="night"
            className="h-9 w-full cursor-pointer rounded border border-white/15 bg-[#1e1f22] px-2.5 text-xs text-[#f2f3f5] outline-none focus:border-[#5865f2]"
          >
            <option value="" disabled>
              {previewText(row.placeholder || copy.selectToTrigger)}
            </option>
            {row.options.map((option, optionIndex) => (
              <option key={`${option.value}-${optionIndex}`} value={option.value}>
                {option.emoji ? `${option.emoji} ` : ""}
                {previewText(option.label)}
              </option>
            ))}
          </select>
        ) : (
          <div
            key={index}
            aria-label={copy.selectPreviewOnly}
            className={cn(
              "flex h-9 w-full items-center justify-between rounded border border-black/20 bg-[#1e1f22] px-3 text-xs text-[#b5bac1]",
              row.disabled && "opacity-40",
            )}
          >
            <span>{previewText(selectPlaceholder(row, copy))}</span>
            <ChevronDown className="size-4" aria-hidden="true" />
          </div>
        ),
      )}
    </div>
  );
}

function PollPreview({ poll, copy }: { poll: PollSpec; copy: DiscordMessageCopy }) {
  return (
    <div className="mt-2.5 rounded-lg border border-white/10 bg-[#2b2d31] p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
        <Vote className="size-3.5 text-[#b5bac1]" aria-hidden="true" />
        <span>{previewText(poll.question || copy.pollFallback)}</span>
      </div>
      <div className="mt-2 space-y-1.5">
        {poll.answers.map((answer, index) => (
          <div
            key={index}
            className="flex items-center gap-2 rounded border border-white/10 bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#dbdee1]"
          >
            {answer.emoji && <span>{answer.emoji}</span>}
            <span>{previewText(answer.text)}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-[#949ba4]">
        {poll.allow_multiselect ? copy.pollMultiple : copy.pollSingle} • {poll.duration_hours}h
      </p>
    </div>
  );
}

function CanvasImage({ canvas, className }: { canvas: DrawnCanvas; className?: string }) {
  return (
    <Suspense fallback={null}>
      <CanvasSvg
        canvas={canvas}
        role="img"
        className={cn("mt-2 block h-auto max-h-80 max-w-full rounded-lg", className)}
        style={{ width: canvas.width }}
      />
    </Suspense>
  );
}

function AttachmentsPreview({ attachments }: { attachments: PreviewAttachment[] }) {
  return (
    <div className="mt-2 space-y-1.5">
      {attachments.map((file, index) =>
        file.image ? (
          <CanvasImage key={index} canvas={file.image.canvas} />
        ) : (
          <div
            key={index}
            className="flex items-center gap-2 rounded border border-white/10 bg-[#2b2d31] px-3 py-2 text-xs text-[#dbdee1]"
          >
            <FileText className="size-4 shrink-0 text-[#949ba4]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-[#00a8fc]">{file.filename || "file.txt"}</p>
              <p className="truncate text-[11px] text-[#949ba4]">{previewText(file.content)}</p>
            </div>
          </div>
        ),
      )}
    </div>
  );
}

function ModalPreview({
  modal,
  copy,
  onModalSubmit,
}: {
  modal: { id?: string; title: string; inputs: ModalInputSpec[] };
  copy: DiscordMessageCopy;
  onModalSubmit?: (modalId: string, values: Record<string, string>) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(modal.inputs.map((input) => [input.id, input.value || ""])),
  );
  const inputClass =
    "mt-1 w-full rounded border border-white/15 bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none focus:border-[#5865f2]";

  return (
    <div className="mt-2 rounded-lg border border-white/15 bg-[#313338] p-3">
      <p className="text-sm font-semibold text-white">
        {previewText(modal.title || copy.modalFallback)}
      </p>
      <div className="mt-2.5 space-y-2.5">
        {modal.inputs.map((input, index) => (
          <div key={index}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#b5bac1]">
              {previewText(input.label || copy.fieldFallback)}
              {input.required && <span className="ml-0.5 text-[#f23f43]">*</span>}
            </p>
            {onModalSubmit ? (
              input.style === "paragraph" ? (
                <textarea
                  rows={2}
                  value={values[input.id] ?? ""}
                  onChange={(event) =>
                    setValues((prev) => ({ ...prev, [input.id]: event.target.value }))
                  }
                  placeholder={input.placeholder || copy.typeSample}
                  className={inputClass}
                />
              ) : (
                <input
                  type="text"
                  value={values[input.id] ?? ""}
                  onChange={(event) =>
                    setValues((prev) => ({ ...prev, [input.id]: event.target.value }))
                  }
                  placeholder={input.placeholder || copy.typeSample}
                  className={inputClass}
                />
              )
            ) : (
              <div
                className={cn(
                  "mt-1 rounded border border-black/30 bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#949ba4]",
                  input.style === "paragraph" && "min-h-12",
                )}
              >
                {previewText(input.value || input.placeholder || copy.userTypesHere)}
              </div>
            )}
          </div>
        ))}
      </div>
      {onModalSubmit && (
        <button
          type="button"
          onClick={() => onModalSubmit(modal.id ?? "", values)}
          className="mt-3 w-full cursor-pointer rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4]"
        >
          {modal.id ? copy.submitModal(modal.id) : copy.submitUnnamedModal}
        </button>
      )}
    </div>
  );
}

/**
 * One message as Discord draws it: the author's avatar, name and badge, then the message.
 * `header` goes above, for the editor's note of which trigger sends it.
 */
export function DiscordMessage({
  locale,
  authorName,
  avatarSrc,
  webhook = false,
  message,
  interactiveActions,
  header,
}: {
  locale: Locale;
  authorName: string;
  avatarSrc: string;
  webhook?: boolean;
  message: DiscordMessageBody;
  interactiveActions?: InteractivePreviewActions;
  header?: ReactNode;
}) {
  const copy = translated(DISCORD_MESSAGE_COPY, "discordMessage", locale);
  const embedded = message.embeds?.length
    ? message.attachments?.find((file) => file.image?.inEmbed)
    : undefined;
  const embeddedImage = embedded?.image?.canvas;
  const files = message.attachments?.filter((file) => file !== embedded) ?? [];
  return (
    <article className="border-t border-white/10 px-4 py-4 first:border-t-0">
      {header}
      <div className="flex items-start gap-2.5">
        <img
          src={avatarSrc}
          loading="lazy"
          alt=""
          className="mt-0.5 size-9 shrink-0 rounded-full bg-[#5865f2]"
          referrerPolicy="no-referrer"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold text-white">{authorName}</span>
            <span className="rounded bg-[#5865f2] px-1 py-0.5 text-[9px] font-bold tracking-wide text-white uppercase">
              {webhook ? copy.webhookBadge : copy.appBadge}
            </span>
          </div>
          {message.content && (
            <div className="mt-1 text-sm leading-snug text-[#dbdee1]">
              <DiscordText text={previewText(message.content)} locale={locale} />
            </div>
          )}
          {message.embeds?.map((embed, index) => (
            <EmbedPreview
              key={index}
              embed={embed}
              image={index === 0 ? embeddedImage : undefined}
              copy={copy}
              locale={locale}
            />
          ))}
          {message.poll && <PollPreview poll={message.poll} copy={copy} />}
          {files.length > 0 && <AttachmentsPreview attachments={files} />}
          {message.components && (
            <ComponentsPreview
              components={message.components}
              copy={copy}
              interactiveActions={interactiveActions}
            />
          )}
          {message.modal && (
            <ModalPreview
              modal={message.modal}
              copy={copy}
              onModalSubmit={interactiveActions?.onModalSubmit}
            />
          )}
        </div>
      </div>
    </article>
  );
}
