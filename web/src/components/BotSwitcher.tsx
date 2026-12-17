import { type CSSProperties, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronsUpDown, LayoutGrid, Plus } from "lucide-react";
import { Link } from "react-router";
import { avatarUrl } from "../api.ts";
import { useShellSlots } from "../lib/shellSlots.ts";
import { cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Bot } from "../types.ts";
import { AddBotDialog } from "./AddBotDialog.tsx";
import { Avatar, StatusBadge } from "./ui.tsx";

const MENU_WIDTH = 280;
const MENU_GAP = 6;

const MENU_ROW =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-sm px-2 py-1.5 text-left text-[13px] leading-[18px] font-medium text-ink transition-colors hover:bg-surface-3 [&>svg]:size-4 [&>svg]:shrink-0";

/** Under the button, or beside it when the sidebar is an icon rail; never past the window. */
function menuPosition(button: HTMLElement, rail: boolean): CSSProperties {
  const box = button.getBoundingClientRect();
  const width = Math.min(Math.max(box.width, MENU_WIDTH), window.innerWidth - 2 * MENU_GAP);
  const left = rail ? box.right + MENU_GAP : box.left;
  const top = rail ? box.top : box.bottom + MENU_GAP;
  return {
    width,
    left: Math.max(MENU_GAP, Math.min(left, window.innerWidth - width - MENU_GAP)),
    top,
    maxHeight: window.innerHeight - top - MENU_GAP,
  };
}

/**
 * The bot the sidebar's "Bot" section belongs to. Opens the list of the account's bots, to
 * move to the same page of another one or connect a new one.
 */
export function BotSwitcher({ bot, bots, page }: { bot: Bot; bots: readonly Bot[]; page: string }) {
  const { copy } = useI18n();
  const slots = useShellSlots();
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties>({});
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const rail = slots.sidebarCollapsed;
  const close = () => menu.current?.hidePopover();

  return (
    <>
      {slots.sidebarBot &&
        createPortal(
          <>
            <button
              ref={button}
              type="button"
              popoverTarget={menuId}
              aria-expanded={open}
              title={rail ? `${bot.name} — ${copy.nav.switchBot}` : undefined}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2.5 rounded-md border border-line bg-surface-2 px-2 py-1.5 text-left text-[13px] leading-[18px] font-semibold text-ink transition-colors hover:border-line-strong",
                rail && "md:size-9 md:justify-center md:p-0",
              )}
            >
              <Avatar src={avatarUrl(bot.application_id, bot.avatar)} kind="bot" size={24} />
              <span className={cn("min-w-0 flex-1 truncate", rail && "md:hidden")}>{bot.name}</span>
              <ChevronsUpDown
                className={cn("size-4 shrink-0 text-ink-muted", rail && "md:hidden")}
                aria-hidden="true"
              />
              <span className="visually-hidden">{copy.nav.switchBot}</span>
            </button>
            <div
              ref={menu}
              id={menuId}
              popover="auto"
              style={position}
              onBeforeToggle={(event) => {
                if (event.newState === "open" && button.current) {
                  setPosition(menuPosition(button.current, rail));
                }
              }}
              onToggle={(event) => setOpen(event.newState === "open")}
              className="m-0 overflow-y-auto rounded-lg border border-line bg-surface-2 p-1.5 text-ink shadow-pop"
            >
              <nav aria-label={copy.nav.yourBots}>
                <p className="px-2 pt-1 pb-1.5 text-[11px] leading-[14px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
                  {copy.nav.yourBots}
                </p>
                <ul className="grid grid-cols-1 gap-px">
                  {bots.map((item) => (
                    <li key={item.id}>
                      <Link
                        to={`/bots/${item.id}${page}`}
                        aria-current={item.id === bot.id ? "page" : undefined}
                        onClick={close}
                        className={cn(MENU_ROW, item.id === bot.id && "bg-surface-3")}
                      >
                        <Avatar
                          src={avatarUrl(item.application_id, item.avatar)}
                          kind="bot"
                          size={28}
                        />
                        <span className="grid min-w-0 flex-1 gap-0.5">
                          <span className="truncate font-semibold">{item.name}</span>
                          <StatusBadge bot={item} />
                        </span>
                        {item.id === bot.id && (
                          <Check className="text-spark-ink" aria-hidden="true" />
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
              <div className="mt-1.5 grid grid-cols-1 gap-px border-t border-line pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    close();
                    setAdding(true);
                  }}
                  className={MENU_ROW}
                >
                  <Plus aria-hidden="true" />
                  {copy.nav.addBot}
                </button>
                <Link to="/" onClick={close} className={MENU_ROW}>
                  <LayoutGrid aria-hidden="true" />
                  {copy.nav.allBots}
                </Link>
              </div>
            </div>
          </>,
          slots.sidebarBot,
        )}
      <AddBotDialog open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
