import { Image as ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { ImageSession } from "../../blocks/fieldSessions.ts";
import { useCloudBot } from "../../lib/cloudBot.ts";
import { imageSource } from "../../lib/media.ts";
import { useUser } from "../../lib/session.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { cloudCopy } from "../cloud/copy.ts";
import { Button } from "../ui.tsx";
import { InlineVariables } from "./InlineVariables.tsx";
import { keepFocus } from "./useSuggestions.ts";

/** Below an image field: the image it shows, and the way to those of the Cloud. */
export function ImagePicker({
  session,
  onChoose,
}: {
  session: ImageSession;
  /** Opens the Cloud. The field is no longer edited by then. */
  onChoose: () => void;
}) {
  const { locale } = useI18n();
  const copy = cloudCopy(locale);
  const hasCloud = useUser()?.cloud === true;
  const { input } = session;
  const [value, setValue] = useState(input.value);
  const [failed, setFailed] = useState<string | null>(null);
  const source = imageSource(value, useCloudBot());

  useEffect(() => {
    const onInput = () => setValue(input.value);
    input.setAttribute("aria-label", copy.fieldLabel);
    input.addEventListener("input", onInput);
    return () => input.removeEventListener("input", onInput);
  }, [input, copy]);

  return (
    <div className="grid min-w-64 gap-2 p-1.5 font-sans text-ink" onMouseDown={keepFocus}>
      {source && failed !== source && (
        <img
          src={source}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(source)}
          className="h-28 w-full rounded-sm bg-surface-3 object-contain"
        />
      )}
      {hasCloud && (
        <Button size="sm" variant="secondary" onClick={onChoose}>
          <ImageIcon aria-hidden="true" />
          {copy.choose}
        </Button>
      )}
      <p className="text-xs text-ink-muted">{copy.fieldHint}</p>
      <InlineVariables session={session} />
    </div>
  );
}
