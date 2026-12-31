import { type FormEvent, useEffect, useId, useState } from "react";
import { api } from "../../api.ts";
import type { Media, MediaUses } from "../../lib/media.ts";
import { forgetMedia, rememberMedia } from "../../lib/mediaNames.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { Button, Dialog, Input, Notice } from "../ui.tsx";
import { cloudCopy } from "./copy.ts";

const MAX_NAME_LENGTH = 100;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function RenameMediaDialog({
  botId,
  media,
  onClose,
  onRenamed,
}: {
  botId: string;
  media: Media;
  onClose: () => void;
  onRenamed: (media: Media) => void;
}) {
  const { locale } = useI18n();
  const copy = cloudCopy(locale);
  const formId = useId();
  const [name, setName] = useState(media.name);
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const saved = await api.renameMedia(botId, media.id, name.trim());
      rememberMedia(botId, saved);
      onRenamed(saved);
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={copy.renameTitle}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button type="submit" form={formId} disabled={isBusy || name.trim() === ""}>
            {copy.save}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void submit(event)}>
        <label className="grid gap-1.5 text-[13px] font-medium">
          {copy.nameLabel}
          <Input
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      </form>
      {error && <Notice tone="danger">{error}</Notice>}
    </Dialog>
  );
}

/** Says whether the bot shows an image before it is deleted. */
export function DeleteMediaDialog({
  botId,
  media,
  onClose,
  onDeleted,
}: {
  botId: string;
  media: Media;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { locale } = useI18n();
  const copy = cloudCopy(locale);
  const [uses, setUses] = useState<MediaUses | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isShown = uses !== null && (uses.live || uses.drafted);

  useEffect(() => {
    let isActive = true;
    api
      .mediaUses(botId, media.id)
      .then((found) => isActive && setUses(found))
      .catch((failure: unknown) => isActive && setError(messageOf(failure)));
    return () => {
      isActive = false;
    };
  }, [botId, media.id]);

  const remove = async () => {
    setBusy(true);
    try {
      await api.deleteMedia(botId, media.id);
      forgetMedia(botId, media.id);
      onDeleted();
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={copy.deleteTitle}
      description={copy.deleteText(media.name)}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={isBusy || uses === null}
            onClick={() => void remove()}
          >
            {copy.confirmDelete}
          </Button>
        </>
      }
    >
      {uses === null && !error && <p className="text-sm text-ink-muted">{copy.checkingUses}</p>}
      {uses && !isShown && <p className="text-sm text-ink-muted">{copy.notUsed}</p>}
      {isShown && <Notice tone="warning">{uses.live ? copy.usedLive : copy.usedDraft}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
    </Dialog>
  );
}
