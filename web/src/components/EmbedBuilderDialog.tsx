import { useMemo, useState } from "react";
import { Clock, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  buildRichMessageBlockState,
  discordTimestampToken,
  draftMessage,
  type EmbedDraftSpec,
} from "../blocks/embedBuilder.ts";
import type { PreviewMessage } from "../blocks/preview.ts";
import { applyWatermark, planWatermark } from "../blocks/watermark.ts";
import type { Plan } from "../api.ts";
import { mediaId } from "../lib/media.ts";
import type { Bot as BotRecord, BotResources, ButtonStyle } from "../types.ts";
import type { Say } from "../lib/say.ts";
import { useSay } from "../lib/useSay.ts";
import { ChosenMedia, MediaPickerButton } from "./cloud/MediaPicker.tsx";
import { MessagePreview } from "./DiscordPreview.tsx";
import { Button, Dialog, Input } from "./ui.tsx";
import type * as Blockly from "blockly";

function initialDraft(say: Say): EmbedDraftSpec {
  return {
    actionKind: "reply_rich",
    channelId: "{channel.id}",
    ephemeral: false,
    content: "",
    title: say("Server Announcement", "Annonce du serveur"),
    titleUrl: "",
    description: say("Share details here with {user}.", "Écrivez ici les détails pour {user}."),
    color: "#5865F2",
    timestamp: true,
    authorName: "",
    authorUrl: "",
    authorIconUrl: "",
    footerText: "",
    footerIconUrl: "",
    thumbnailUrl: "",
    imageUrl: "",
    fields: [
      {
        name: say("Summary", "Résumé"),
        value: say("Ready to review", "Prêt à relire"),
        inline: true,
      },
    ],
    buttons: [],
  };
}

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
  const say = useSay();
  const [spec, setSpec] = useState<EmbedDraftSpec>(() => initialDraft(say));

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
    const message = draftMessage(spec, say);
    return {
      handlerIndex: 0,
      trigger:
        spec.actionKind === "reply_rich"
          ? say("/command", "/commande")
          : say("send in {value}", "envoi dans {value}", { value: spec.channelId || "#channel" }),
      kind: spec.actionKind === "reply_rich" ? "reply" : "message",
      ephemeral: spec.actionKind === "reply_rich" && spec.ephemeral,
      ...message,
      embeds: watermark ? applyWatermark(message.embeds, watermark.iconUrl) : message.embeds,
    };
  }, [spec, watermark, say]);

  const insertTimestamp = () => {
    const token = discordTimestampToken(Math.floor(Date.now() / 1000) + 3600, "R");
    setSpec((prev) => ({
      ...prev,
      description: prev.description ? `${prev.description} ${token}` : token,
    }));
  };

  const handleInsert = () => {
    const state = buildRichMessageBlockState(spec, say);
    onInsertStack(state);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={say("Visual Embed & Rich Message Studio", "Créateur d'embeds et de messages enrichis")}
      description={say(
        "Design an embed, attach action buttons, preview it live, and insert the connected blocks.",
        "Composez un embed, ajoutez des boutons, voyez l'aperçu en direct et insérez les blocs reliés.",
      )}
    >
      <div className="grid gap-5 md:grid-cols-[1.15fr_1fr]">
        <div className="max-h-[62dvh] space-y-3 overflow-y-auto pr-1 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-medium">{say("Action type", "Type d'action")}</span>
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
                <option value="reply_rich">
                  {say("Reply to trigger", "Répondre au déclencheur")}
                </option>
                <option value="send_rich_message">
                  {say("Send to channel", "Envoyer dans un salon")}
                </option>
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
                <span>
                  {say(
                    "Only visible to triggering user (ephemeral)",
                    "Visible uniquement par la personne",
                  )}
                </span>
              </label>
            ) : (
              <label className="space-y-1">
                <span className="font-medium">
                  {say("Channel ID or template", "ID du salon ou placeholder")}
                </span>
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
            <span className="font-medium">
              {say(
                "Message text above embed (optional)",
                "Texte au-dessus de l'embed (facultatif)",
              )}
            </span>
            <Input
              value={spec.content}
              onChange={(event) => setSpec((prev) => ({ ...prev, content: event.target.value }))}
              placeholder={say("Hey {user}, check this out!", "{user}, regardez ça !")}
            />
          </label>

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="space-y-1">
              <span className="font-medium">{say("Embed title", "Titre de l'embed")}</span>
              <Input
                value={spec.title}
                onChange={(event) => setSpec((prev) => ({ ...prev, title: event.target.value }))}
              />
            </label>
            <div className="space-y-1">
              <span className="block font-medium">{say("Color", "Couleur")}</span>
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
                    aria-label={say("Color {hex}", "Couleur {hex}", { hex })}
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
              <span className="font-medium">{say("Description", "Description")}</span>
              <button
                type="button"
                onClick={insertTimestamp}
                className="inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted"
              >
                <Clock className="size-3" aria-hidden="true" />
                {say("Insert <t:UNIX:R>", "Insérer <t:UNIX:R>")}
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
              <span className="font-medium">{say("Author (optional)", "Auteur (facultatif)")}</span>
              <Input
                value={spec.authorName}
                onChange={(event) =>
                  setSpec((prev) => ({ ...prev, authorName: event.target.value }))
                }
                placeholder="{user.name}"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">
                {say("Footer (optional)", "Pied de page (facultatif)")}
              </span>
              <Input
                value={spec.footerText}
                onChange={(event) =>
                  setSpec((prev) => ({ ...prev, footerText: event.target.value }))
                }
                placeholder={say("Footer note", "Note de pied de page")}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <ImageAddress
              label={say("Thumbnail URL", "URL de la petite image")}
              value={spec.thumbnailUrl}
              onChange={(thumbnailUrl) => setSpec((prev) => ({ ...prev, thumbnailUrl }))}
            />
            <ImageAddress
              label={say("Image URL", "URL de l'image")}
              value={spec.imageUrl}
              onChange={(imageUrl) => setSpec((prev) => ({ ...prev, imageUrl }))}
            />
          </div>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={spec.timestamp}
              onChange={(event) =>
                setSpec((prev) => ({ ...prev, timestamp: event.target.checked }))
              }
            />
            <span>
              {say("Show current footer timestamp", "Afficher la date dans le pied de page")}
            </span>
          </label>

          <div className="space-y-2 rounded-lg border p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold">
                {say("Fields", "Champs")} ({spec.fields.length})
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setSpec((prev) => ({
                    ...prev,
                    fields: [
                      ...prev.fields,
                      { name: say("Field", "Champ"), value: say("Value", "Valeur"), inline: true },
                    ],
                  }))
                }
              >
                <Plus className="size-3" aria-hidden="true" />
                {say("Add field", "Ajouter un champ")}
              </Button>
            </div>
            {spec.fields.map((field, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-1.5">
                <Input
                  value={field.name}
                  placeholder={say("Name", "Nom")}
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
                  placeholder={say("Value", "Valeur")}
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
                  {say("Inline", "Sur la même ligne")}
                </label>
                <button
                  type="button"
                  aria-label={say("Remove field", "Retirer le champ")}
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
              <span className="font-semibold">
                {say("Action buttons", "Boutons")} ({spec.buttons.length}/5)
              </span>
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
                        label: say("Action", "Action"),
                        style: "primary",
                        id: `btn_${prev.buttons.length + 1}`,
                      },
                    ],
                  }))
                }
              >
                <Plus className="size-3" aria-hidden="true" />
                {say("Add button", "Ajouter un bouton")}
              </Button>
            </div>
            {spec.buttons.map((btn, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-1.5">
                <Input
                  value={btn.label}
                  placeholder={say("Label", "Libellé")}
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
                  <option value="primary">{say("Blue", "Bleu")}</option>
                  <option value="secondary">{say("Grey", "Gris")}</option>
                  <option value="success">{say("Green", "Vert")}</option>
                  <option value="danger">{say("Red", "Rouge")}</option>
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
                  aria-label={say("Remove button", "Retirer le bouton")}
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
              {say("Live Embed Preview", "Aperçu de l'embed en direct")}
            </p>
            <div className="max-h-[48dvh] overflow-y-auto">
              <MessagePreview message={previewMessage} bot={bot} />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-[#18191c] px-4 py-3">
            <Button variant="ghost" size="sm" onClick={onClose} className="text-[#dbdee1]">
              {say("Cancel", "Annuler")}
            </Button>
            <Button size="sm" onClick={handleInsert}>
              <Sparkles className="size-3.5" aria-hidden="true" />
              {say("Insert block stack", "Insérer les blocs")}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** An image of the web, by its address, or one of the Cloud, by its name. */
function ImageAddress({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const media = mediaId(value);
  return (
    <div className="space-y-1.5">
      {media ? (
        <div className="space-y-1">
          <span className="font-medium">{label}</span>
          <ChosenMedia id={media} label={label} onRemove={() => onChange("")} />
        </div>
      ) : (
        <label className="space-y-1">
          <span className="font-medium">{label}</span>
          <Input
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="https://…"
          />
        </label>
      )}
      <MediaPickerButton onPick={onChange} />
    </div>
  );
}
