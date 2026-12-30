/**
 * The buttons Disblock adds and answers itself: the two of a confirmation, and the ones that
 * turn the pages of a list. The bot sends the same ones, see `dispatch/clicks.rs`.
 */
import type { ButtonStyle, ComponentRow, Embed } from "../types.ts";
import { DISCORD_LIMITS } from "../discord/discordLimits.ts";

/** What starts the ID of these buttons. No component of a program may use it. */
export const RESERVED_ID_PREFIX = "disblock:";

/** The most items a page may hold. */
export const MAX_PAGE_ITEMS = 25;

/** A list shown page by page, with its items as they are written. */
export interface ListPages {
  title: string;
  items: readonly string[];
  perPage: number;
}

export type OwnButton =
  | { type: "answer"; confirmed: boolean }
  /** `message` is the place of the list among the messages of the run. */
  | { type: "page"; message: number; page: number };

/** What a click on one of these buttons asks for, or null when the program answers it. */
export function parseOwnButton(id: string): OwnButton | null {
  if (!id.startsWith(RESERVED_ID_PREFIX)) {
    return null;
  }
  const action = id.slice(RESERVED_ID_PREFIX.length);
  if (action === "yes" || action === "no") {
    return { type: "answer", confirmed: action === "yes" };
  }
  const [message, page] = action.split(":").map(Number);
  return Number.isInteger(message) && Number.isInteger(page)
    ? { type: "page", message: message!, page: page! }
    : null;
}

/** The two buttons under a question. */
export function answerButtons(
  yesLabel: string,
  noLabel: string,
  style: ButtonStyle,
): ComponentRow[] {
  const button = (action: string, label: string, buttonStyle: ButtonStyle) => ({
    type: "action" as const,
    id: `${RESERVED_ID_PREFIX}${action}`,
    label,
    style: buttonStyle,
    disabled: false,
  });
  return [
    {
      type: "buttons",
      buttons: [button("yes", yesLabel, style), button("no", noLabel, "secondary")],
    },
  ];
}

/** One page of a list, with its buttons when there are several. */
export function listPage(
  { title, items, perPage }: ListPages,
  message: number,
  wanted: number,
): { embeds: Embed[]; components: ComponentRow[] } {
  const last = Math.max(1, Math.ceil(items.length / perPage)) - 1;
  const page = Math.min(Math.max(wanted, 0), last);
  const button = (action: string, label: string, disabled: boolean) => ({
    type: "action" as const,
    id: `${RESERVED_ID_PREFIX}${message}:${action}`,
    label,
    style: "secondary" as const,
    disabled,
  });
  const turn = (label: string, to: number) =>
    to < 0 || to > last ? button(label, label, true) : button(String(to), label, false);
  return {
    embeds: [
      {
        title,
        description: items.slice(page * perPage, (page + 1) * perPage).join("\n") || "—",
        fields: [],
        timestamp: false,
      },
    ],
    components:
      last === 0
        ? []
        : [
            {
              type: "buttons",
              buttons: [
                turn("◀", page - 1),
                button("count", `${page + 1} / ${last + 1}`, true),
                turn("▶", page + 1),
              ],
            },
          ],
  };
}

/** The items as the bot writes them: without blank ones, and short enough for a full page. */
export function pageItems(items: readonly string[], perPage: number): string[] {
  const room = Math.floor(DISCORD_LIMITS.MAX_EMBED_DESCRIPTION_LEN / perPage) - 1;
  return items
    .map((item) => Array.from(item.trim()).slice(0, room).join(""))
    .filter((item) => item !== "");
}
