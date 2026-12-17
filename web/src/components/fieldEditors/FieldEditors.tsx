import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import {
  type FieldSession,
  hostFieldSessions,
  type ImageSession,
} from "../../blocks/fieldSessions.ts";
import type { BotResources } from "../../types.ts";
import { ChoicesPicker } from "./ChoicesPicker.tsx";
import { ColourPicker } from "./ColourPicker.tsx";
import { EmojiPicker } from "./EmojiPicker.tsx";
import { MediaPickerDialog } from "../cloud/MediaPicker.tsx";
import { ImagePicker } from "./ImagePicker.tsx";
import { InlineVariables } from "./InlineVariables.tsx";
import { ResourcePicker } from "./ResourcePicker.tsx";
import { TextEditor } from "./TextEditor.tsx";

/** Draws the help of the field being edited, inside the drop-down Blockly opened for it. */
export function FieldEditors({ resources }: { resources: BotResources | null }) {
  const [session, setSession] = useState<FieldSession | null>(null);
  /** The field an image of the Cloud is being chosen for. */
  const [imageField, setImageField] = useState<ImageSession["field"] | null>(null);

  useEffect(
    () =>
      hostFieldSessions((next) => {
        if (next) {
          // Blockly measures the help to place it right after this call.
          flushSync(() => setSession(next));
        } else {
          setSession(null);
        }
      }),
    [],
  );

  const chooseImage = (image: ImageSession) => {
    image.close();
    setImageField(image.field);
  };

  return (
    <>
      {session &&
        createPortal(
          <FieldHelp session={session} resources={resources} onChooseImage={chooseImage} />,
          session.container,
        )}
      {imageField && (
        <MediaPickerDialog
          onClose={() => setImageField(null)}
          onPick={(address) => {
            setImageField(null);
            // The block can have been removed meanwhile, from another tab.
            if (imageField.getSourceBlock()?.isDisposed() === false) {
              imageField.setValue(address);
            }
          }}
        />
      )}
    </>
  );
}

function FieldHelp({
  session,
  resources,
  onChooseImage,
}: {
  session: FieldSession;
  resources: BotResources | null;
  onChooseImage: (session: ImageSession) => void;
}) {
  switch (session.kind) {
    case "text":
      return <TextEditor session={session} />;
    case "inline":
      return <InlineVariables session={session} />;
    case "resource":
      return <ResourcePicker session={session} resources={resources} />;
    case "emoji":
      return <EmojiPicker session={session} />;
    case "colour":
      return <ColourPicker session={session} />;
    case "image":
      return <ImagePicker session={session} onChoose={() => onChooseImage(session)} />;
    case "choices":
      return <ChoicesPicker session={session} />;
  }
}
