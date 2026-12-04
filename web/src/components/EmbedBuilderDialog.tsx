import { useMemo, useState } from "react";
import { Clock, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  buildRichMessageBlockState,
  discordTimestampToken,
  type EmbedDraftSpec,
} from "../blocks/embedBuilder.ts";
import type { PreviewMessage } from "../blocks/preview.ts";
import { applyWatermark, planWatermark } from "../blocks/watermark.ts";
import type { Plan } from "../api.ts";
import type { Bot as BotRecord, BotResources, ButtonStyle, Embed } from "../types.ts";
import { MessagePreview } from "./DiscordPreview.tsx";
import { Button, Dialog, Input } from "./ui.tsx";
import type * as Blockly from "blockly";

const INITIAL_DRAFT: EmbedDraftSpec = {
  actionKind: "reply_rich",
  channelId: "{channel.id}",
  ephemeral: false,
  content: "",
  title: "Server Announcement",
  description: "Share details here with {user}.",
  color: "#5865F2",
  timestamp: true,
  authorName: "",
  footerText: "",
  thumbnailUrl: "",
  imageUrl: "",
  fields: [{ name: "Summary", value: "Ready to review", inline: true }],
  buttons: [],
};

const COLOR_SWATCHES = ["#5865F2", "#57F287", "#FEE75C", "#EB459E", "#ED4245", "#F59E0B"];

/**
 * Side-by-side visual composer that previews a Discord rich message + embed and
 * inserts the generated Blockly stack directly into the workspace.
 */
export function EmbedBuilderDialog({
  open,
  bot,
  resources,
  plan = null,
  onClose,
  onInsertStack,
}: {
  open: boolean;
  bot: BotRecord;
  resources?: BotResources | null;
  /** The bot's plan, once known: Free previews the watermark. */
  plan?: Plan | null;
  onClose: () => void;
  onInsertStack: (state: Blockly.serialization.blocks.State) => void;
}) {
  const [spec, setSpec] = useState<EmbedDraftSpec>(INITIAL_DRAFT);

  const channels = useMemo(() => {
    const out: Array<{ id: string; name: string }> = [];
    for (const guild of resources?.guilds ?? []) {
      for (const ch of guild.channels) {
        if (!out.some((item) => item.id === ch.id)) {
          out.push({ id: ch.id, name: ch.name });
        }
      }
    }
    return out;
  }, [resources]);

  const watermark = useMemo(() => planWatermark(plan), [plan]);
  const previewMessage: PreviewMessage = useMemo(() => {
    const embeds: Embed[] = [
      {
        title: spec.title || undefined,
        description: spec.description || undefined,
        color: spec.color || "#5865F2",
        timestamp: spec.timestamp,
        ...(spec.authorName.trim() ? { author: { name: spec.authorName.trim() } } : {}),
        ...(spec.footerText.trim() ? { footer: { text: spec.footerText.trim() } } : {}),
        ...(spec.thumbnailUrl.trim() ? { thumbnail_url: spec.thumbnailUrl.trim() } : {}),
        ...(spec.imageUrl.trim() ? { image_url: spec.imageUrl.trim() } : {}),
        fields: spec.fields
          .filter((f) => f.name.trim() || f.value.trim())
          .map((f) => ({ name: f.name || "Field", value: f.value || "Value", inline: f.inline })),
      },
    ];
    return {
      handlerIndex: 0,
      trigger:
        spec.actionKind === "reply_rich" ? "/command" : `send in ${spec.channelId || "#channel"}`,
      kind: spec.actionKind === "reply_rich" ? "reply" : "message",
      content: spec.content,
      ephemeral: spec.actionKind === "reply_rich" && spec.ephemeral,
      embeds: watermark ? applyWatermark(embeds, watermark.iconUrl) : embeds,
      ...(spec.buttons.length > 0
        ? {
            components: [
              {
                type: "buttons" as const,
                buttons: spec.buttons.slice(0, 5).map((btn) => ({
                  type: "action" as const,
                  id: btn.id || "btn",
                  label: btn.label || "Button",
                  style: btn.style,
                  disabled: false,
                })),
              },
            ],
          }
        : {}),
    };
  }, [spec, watermark]);

  const insertTimestamp = () => {
    const token = discordTimestampToken(Math.floor(Date.now() / 1000) + 3600, "R");
    setSpec((prev) => ({
      ...prev,
      description: prev.description ? `${prev.description} ${token}` : token,
    }));
  };

  const handleInsert = () => {
    const state = buildRichMessageBlockState(spec);
    onInsertStack(state);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title="Visual Embed & Rich Message Studio"
      description="Design an embed, attach action buttons, preview it live, and insert the connected blocks."
    >
      <div className="grid gap-5 md:grid-cols-[1.15fr_1fr]">
        <div className="max-h-[62dvh] space-y-3 overflow-y-auto pr-1 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-medium">Action type</span>
              <select
                value={spec.actionKind}
                onChange={(event) =>
                  setSpec((prev) => ({
                    ...prev,
                    actionKind: event.target.value as EmbedDraftSpec["actionKind"],
                  }))
                }
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="reply_rich">Reply to trigger</option>
                <option value="send_rich_message">Send to channel</option>
              </select>
            </label>
            {spec.actionKind === "reply_rich" ? (
              <label className="flex items-end gap-2 pb-2">
                <input
                  type="checkbox"
                  checked={spec.ephemeral}
                  onChange={(event) =>
                    setSpec((prev) => ({ ...prev, ephemeral: event.target.checked }))
                  }
                />
                <span>Only visible to triggering user (ephemeral)</span>
              </label>
            ) : (
              <label className="space-y-1">
                <span className="font-medium">Channel ID or template</span>
                <Input
                  list="embed-builder-channels"
                  value={spec.channelId}
                  onChange={(event) =>
                    setSpec((prev) => ({ ...prev, channelId: event.target.value }))
                  }
                  placeholder="{channel.id}"
                />
                <datalist id="embed-builder-channels">
                  <option value="{channel.id}" />
                  <option value="{created.channel.id}" />
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      #{ch.name}
                    </option>
                  ))}
                </datalist>
              </label>
            )}
          </div>

          <label className="block space-y-1">
            <span className="font-medium">Message text above embed (optional)</span>
            <Input
              value={spec.content}
              onChange={(event) => setSpec((prev) => ({ ...prev, content: event.target.value }))}
              placeholder="Hey {user}, check this out!"
            />
          </label>

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="space-y-1">
              <span className="font-medium">Embed title</span>
              <Input
                value={spec.title}
                onChange={(event) => setSpec((prev) => ({ ...prev, title: event.target.value }))}
              />
            </label>
            <div className="space-y-1">
              <span className="block font-medium">Color</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(spec.color) ? spec.color : "#5865F2"}
                  onChange={(event) =>
                    setSpec((prev) => ({ ...prev, color: event.target.value.toUpperCase() }))
                  }
                  className="h-9 w-10 cursor-pointer rounded border border-input bg-transparent p-0.5"
                />
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Color ${hex}`}
                    onClick={() => setSpec((prev) => ({ ...prev, color: hex }))}
                    className="size-5 cursor-pointer rounded-full border border-black/15"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium">Description</span>
              <button
                type="button"
                onClick={insertTimestamp}
                className="inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted"
              >
                <Clock className="size-3" aria-hidden="true" />
                Insert &lt;t:UNIX:R&gt;
              </button>
            </div>
            <textarea
              rows={3}
              value={spec.description}
              onChange={(event) =>
                setSpec((prev) => ({ ...prev, description: event.target.value }))
              }
              className="w-full rounded-md border border-input bg-background p-2.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-medium">Author (optional)</span>
              <Input
                value={spec.authorName}
                onChange={(event) =>
                  setSpec((prev) => ({ ...prev, authorName: event.target.value }))
                }
                placeholder="{user.name}"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Footer (optional)</span>
              <Input
                value={spec.footerText}
                onChange={(event) =>
                  setSpec((prev) => ({ ...prev, footerText: event.target.value }))
                }
                placeholder="Footer note"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-medium">Thumbnail URL</span>
              <Input
                value={spec.thumbnailUrl}
                onChange={(event) =>
                  setSpec((prev) => ({ ...prev, thumbnailUrl: event.target.value }))
                }
                placeholder="https://…"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Image URL</span>
              <Input
                value={spec.imageUrl}
                onChange={(event) => setSpec((prev) => ({ ...prev, imageUrl: event.target.value }))}
                placeholder="https://…"
              />
            </label>
          </div>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={spec.timestamp}
              onChange={(event) =>
                setSpec((prev) => ({ ...prev, timestamp: event.target.checked }))
              }
            />
            <span>Show current footer timestamp</span>
          </label>

          <div className="space-y-2 rounded-lg border p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Fields ({spec.fields.length})</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setSpec((prev) => ({
                    ...prev,
                    fields: [...prev.fields, { name: "Field", value: "Value", inline: true }],
                  }))
                }
              >
                <Plus className="size-3" aria-hidden="true" />
                Add field
              </Button>
            </div>
            {spec.fields.map((field, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-1.5">
                <Input
                  value={field.name}
                  placeholder="Name"
                  onChange={(event) =>
                    setSpec((prev) => ({
                      ...prev,
                      fields: prev.fields.map((f, i) =>
                        i === idx ? { ...f, name: event.target.value } : f,
                      ),
                    }))
                  }
                />
                <Input
                  value={field.value}
                  placeholder="Value"
                  onChange={(event) =>
                    setSpec((prev) => ({
                      ...prev,
                      fields: prev.fields.map((f, i) =>
                        i === idx ? { ...f, value: event.target.value } : f,
                      ),
                    }))
                  }
                />
                <label className="flex items-center gap-1 text-[11px]">
                  <input
                    type="checkbox"
                    checked={field.inline}
                    onChange={(event) =>
                      setSpec((prev) => ({
                        ...prev,
                        fields: prev.fields.map((f, i) =>
                          i === idx ? { ...f, inline: event.target.checked } : f,
                        ),
                      }))
                    }
                  />
                  Inline
                </label>
                <button
                  type="button"
                  aria-label="Remove field"
                  onClick={() =>
                    setSpec((prev) => ({
                      ...prev,
                      fields: prev.fields.filter((_, i) => i !== idx),
                    }))
                  }
                  className="cursor-pointer p-1 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-2 rounded-lg border p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Action buttons ({spec.buttons.length}/5)</span>
              <Button
                variant="outline"
                size="sm"
                disabled={spec.buttons.length >= 5}
                onClick={() =>
                  setSpec((prev) => ({
                    ...prev,
                    buttons: [
                      ...prev.buttons,
                      {
                        label: "Action",
                        style: "primary",
                        id: `btn_${prev.buttons.length + 1}`,
                      },
                    ],
                  }))
                }
              >
                <Plus className="size-3" aria-hidden="true" />
                Add button
              </Button>
            </div>
            {spec.buttons.map((btn, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-1.5">
                <Input
                  value={btn.label}
                  placeholder="Label"
                  onChange={(event) =>
                    setSpec((prev) => ({
                      ...prev,
                      buttons: prev.buttons.map((b, i) =>
                        i === idx ? { ...b, label: event.target.value } : b,
                      ),
                    }))
                  }
                />
                <select
                  value={btn.style}
                  onChange={(event) =>
                    setSpec((prev) => ({
                      ...prev,
                      buttons: prev.buttons.map((b, i) =>
                        i === idx ? { ...b, style: event.target.value as ButtonStyle } : b,
                      ),
                    }))
                  }
                  className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="primary">Blue</option>
                  <option value="secondary">Grey</option>
                  <option value="success">Green</option>
                  <option value="danger">Red</option>
                </select>
                <Input
                  value={btn.id}
                  placeholder="button_id"
                  onChange={(event) =>
                    setSpec((prev) => ({
                      ...prev,
                      buttons: prev.buttons.map((b, i) =>
                        i === idx ? { ...b, id: event.target.value } : b,
                      ),
                    }))
                  }
                />
                <button
                  type="button"
                  aria-label="Remove button"
                  onClick={() =>
                    setSpec((prev) => ({
                      ...prev,
                      buttons: prev.buttons.filter((_, i) => i !== idx),
                    }))
                  }
                  className="cursor-pointer p-1 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-lg border bg-[#1e1f22] text-[#f2f3f5]">
          <div>
            <p className="border-b border-white/10 px-4 py-2.5 text-xs font-semibold text-[#b5bac1]">
              Live Embed Preview
            </p>
            <div className="max-h-[48dvh] overflow-y-auto">
              <MessagePreview message={previewMessage} bot={bot} />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-[#18191c] px-4 py-3">
            <Button variant="ghost" size="sm" onClick={onClose} className="text-[#dbdee1]">
              Cancel
            </Button>
            <Button size="sm" onClick={handleInsert}>
              <Sparkles className="size-3.5" aria-hidden="true" />
              Insert block stack
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
