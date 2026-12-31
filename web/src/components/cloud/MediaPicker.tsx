import { Image as ImageIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useCloudBot } from "../../lib/cloudBot.ts";
import { mediaAddress } from "../../lib/media.ts";
import { knownMediaName, loadMediaName } from "../../lib/mediaNames.ts";
import { useUser } from "../../lib/session.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { Button, Dialog } from "../ui.tsx";
import { cloudCopy } from "./copy.ts";
import { MediaLibrary } from "./MediaLibrary.tsx";

/** Picks an image of the bot's Cloud, or imports one. Gives its `media:<id>` address. */
export function MediaPickerDialog({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (address: string) => void;
}) {
  const { locale } = useI18n();
  const botId = useCloudBot();
  if (botId === null) {
    return null;
  }
  return (
    // The editors have shortcuts of their own, on the whole page.
    <div className="contents" onKeyDown={(event) => event.stopPropagation()}>
      <Dialog open size="xl" title={cloudCopy(locale).chooseTitle} onClose={onClose}>
        <MediaLibrary botId={botId} onPick={(media) => onPick(mediaAddress(media.id))} />
      </Dialog>
    </div>
  );
}

/** In place of the address field, the image of the Cloud that was chosen. */
export function ChosenMedia({
  id,
  label,
  onRemove,
}: {
  id: string;
  label: string;
  onRemove: () => void;
}) {
  const { locale } = useI18n();
  const copy = cloudCopy(locale);
  const botId = useCloudBot();
  const [found, setFound] = useState<{ id: string; name: string | null }>();
  const known = botId === null ? undefined : knownMediaName(botId, id);
  const name = found?.id === id ? found.name : known;

  useEffect(() => {
    if (botId === null) {
      return;
    }
    let isCurrent = true;
    loadMediaName(botId, id).then(
      (loaded) => {
        if (isCurrent) {
          setFound({ id, name: loaded });
        }
      },
      // Without an answer, the image is still known to be one of the Cloud.
      () => undefined,
    );
    return () => {
      isCurrent = false;
    };
  }, [botId, id]);

  return (
    <div
      role="group"
      aria-label={label}
      className="flex h-9 items-center gap-2 rounded-md border border-line bg-surface-2 pr-1 pl-2.5 text-sm"
    >
      <ImageIcon aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
      <span className="min-w-0 flex-1 truncate">
        {name === null ? copy.missing : (name ?? copy.title)}
      </span>
      <Button
        size="icon"
        variant="ghost"
        className="size-7 shrink-0"
        aria-label={`${copy.remove} (${label})`}
        title={copy.remove}
        onClick={onRemove}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Next to an image address. Shows nothing where the server stores no images. */
export function MediaPickerButton({
  label,
  onPick,
}: {
  /** What the image is for, where only an icon fits. */
  label?: string;
  onPick: (address: string) => void;
}) {
  const { locale } = useI18n();
  const copy = cloudCopy(locale);
  const user = useUser();
  const botId = useCloudBot();
  const [isOpen, setOpen] = useState(false);
  if (!user?.cloud || botId === null) {
    return null;
  }
  return (
    <>
      {label === undefined ? (
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          <ImageIcon aria-hidden="true" />
          {copy.choose}
        </Button>
      ) : (
        <Button
          size="icon"
          variant="ghost"
          className="size-6 shrink-0"
          aria-label={`${copy.choose} (${label})`}
          title={copy.choose}
          onClick={() => setOpen(true)}
        >
          <ImageIcon aria-hidden="true" />
        </Button>
      )}
      {isOpen && (
        <MediaPickerDialog
          onClose={() => setOpen(false)}
          onPick={(address) => {
            setOpen(false);
            onPick(address);
          }}
        />
      )}
    </>
  );
}
