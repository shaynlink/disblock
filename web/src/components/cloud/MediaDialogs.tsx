import { type FormEvent, useEffect, useId, useState } from "react";
import { api } from "../../api.ts";
import type { Media, MediaUse } from "../../lib/media.ts";
import { forgetMedia, rememberMedia } from "../../lib/mediaNames.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { Tag } from "../Tag.tsx";
import { Button, Dialog, Input, Notice } from "../ui.tsx";
import { cloudCopy } from "./copy.ts";

const MAX_NAME_LENGTH = 100;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function RenameMediaDialog({
  media,
  onClose,
  onRenamed,
}: {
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
      const saved = await api.renameMedia(media.id, name.trim());
      rememberMedia(saved);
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

/** Says which bots show an image before it is deleted. */
export function DeleteMediaDialog({
  media,
  onClose,
  onDeleted,
}: {
  media: Media;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { locale } = useI18n();
  const copy = cloudCopy(locale);
  const [uses, setUses] = useState<MediaUse[] | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;
    api
      .mediaUses(media.id)
      .then((found) => isActive && setUses(found))
      .catch((failure: unknown) => isActive && setError(messageOf(failure)));
    return () => {
      isActive = false;
    };
  }, [media.id]);

  const remove = async () => {
    setBusy(true);
    try {
      await api.deleteMedia(media.id);
      forgetMedia(media.id);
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
      {uses?.length === 0 && <p className="text-sm text-ink-muted">{copy.notUsed}</p>}
      {uses && uses.length > 0 && (
        <Notice tone="warning">
          <p>{copy.used}</p>
          <ul className="mt-1.5 grid gap-1">
            {uses.map((use) => (
              <li key={use.bot_id} className="flex items-center gap-2 font-medium">
                <span className="truncate">{use.bot_name}</span>
                <Tag tone="outline">{use.live ? copy.usedLive : copy.usedDraft}</Tag>
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
    </Dialog>
  );
}
