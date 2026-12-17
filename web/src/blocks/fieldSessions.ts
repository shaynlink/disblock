/**
 * The field being edited on the canvas. Blockly's fields open a session with a place to draw
 * in, and the editor page draws its help there, in the app's language and theme.
 */
import * as Blockly from "blockly";

interface Session {
  /** Where the help is drawn, inside Blockly's drop-down. */
  container: HTMLElement;
  field: Blockly.Field<string>;
  block: Blockly.Block;
}

/** A long text, edited in the drop-down itself. */
export interface TextSession extends Session {
  kind: "text";
  maxLength: number;
  /** Writes the text in the field. Undo takes back a whole session at once. */
  change: (text: string) => void;
  close: () => void;
  /** Puts back the text the session started with, then closes it. */
  cancel: () => void;
}

/** A short text, edited on the block, with its help below. */
export interface InlineSession extends Session {
  kind: "inline";
  input: HTMLInputElement;
}

/** A Discord channel, role or member, typed on the block or picked below. */
export interface ResourceSession extends Session {
  kind: "resource";
  resource: DiscordResourceKind;
  input: HTMLInputElement;
  pick: (value: string) => void;
}

/** An emoji, typed on the block or picked below. */
export interface EmojiSession extends Session {
  kind: "emoji";
  input: HTMLInputElement;
  pick: (emoji: string) => void;
}

/** A `#RRGGBB` colour, typed on the block or picked below. */
export interface ColourSession extends Session {
  kind: "colour";
  input: HTMLInputElement;
  change: (colour: string) => void;
  close: () => void;
}

/** The address of an image, typed on the block or picked in the Cloud. */
export interface ImageSession extends Session {
  kind: "image";
  input: HTMLInputElement;
  close: () => void;
}

/** Several values of a predefined list, ticked in the drop-down itself. */
export interface ChoicesSession extends Session {
  kind: "choices";
  list: ChoiceList;
  change: (values: readonly string[]) => void;
  close: () => void;
}

export type DiscordResourceKind = "channel" | "role" | "member";
export type ChoiceList = "channelTypes" | "fileTypes";
export type FieldSession =
  | TextSession
  | InlineSession
  | ResourceSession
  | EmojiSession
  | ColourSession
  | ImageSession
  | ChoicesSession;

type Host = (session: FieldSession | null) => void;

let host: Host | null = null;

/** Sets who draws the sessions, until the returned function is called. */
export function hostFieldSessions(next: Host): () => void {
  host = next;
  return () => {
    if (host === next) {
      host = null;
    }
  };
}

export function hasFieldHost(): boolean {
  return host !== null;
}

/**
 * Opens the drop-down on a field. The host draws before it is placed, so that Blockly knows its
 * size, and it is placed again whenever that size changes.
 *
 * `takesFocus` is false for what is typed on the block: its input already holds the focus, and
 * Blockly throws when a second owner asks for it, leaving the block stuck to the mouse.
 */
export function openFieldSession(
  session: FieldSession,
  takesFocus: boolean,
  onClose?: () => void,
): void {
  const draw = host;
  if (!draw) {
    return;
  }
  const content = Blockly.DropDownDiv.getContentDiv();
  session.container.classList.add("field-help");
  content.replaceChildren(session.container);
  Blockly.DropDownDiv.setColour("var(--surface-2)", "var(--line)");
  draw(session);
  const resize = new ResizeObserver(() => {
    if (Blockly.DropDownDiv.getOwner() === session.field) {
      Blockly.DropDownDiv.repositionForWindowResize();
    }
  });
  Blockly.DropDownDiv.showPositionedByField(
    session.field,
    () => {
      resize.disconnect();
      onClose?.();
      draw(null);
    },
    undefined,
    takesFocus,
  );
  resize.observe(session.container);
}
