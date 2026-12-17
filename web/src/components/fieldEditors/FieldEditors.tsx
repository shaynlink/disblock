import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { type FieldSession, hostFieldSessions } from "../../blocks/fieldSessions.ts";
import type { BotResources } from "../../types.ts";
import { ChoicesPicker } from "./ChoicesPicker.tsx";
import { ColourPicker } from "./ColourPicker.tsx";
import { EmojiPicker } from "./EmojiPicker.tsx";
import { InlineVariables } from "./InlineVariables.tsx";
import { ResourcePicker } from "./ResourcePicker.tsx";
import { TextEditor } from "./TextEditor.tsx";

/** Draws the help of the field being edited, inside the drop-down Blockly opened for it. */
export function FieldEditors({ resources }: { resources: BotResources | null }) {
  const [session, setSession] = useState<FieldSession | null>(null);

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

  if (!session) {
    return null;
  }
  return createPortal(<FieldHelp session={session} resources={resources} />, session.container);
}

function FieldHelp({
  session,
  resources,
}: {
  session: FieldSession;
  resources: BotResources | null;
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
    case "choices":
      return <ChoicesPicker session={session} />;
  }
}
