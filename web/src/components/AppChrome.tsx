import { Fragment, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, ChevronsUpDown } from "lucide-react";
import { Link } from "react-router";
import { useI18n } from "../lib/useI18n.ts";
import { useShellSlots } from "../lib/shellSlots.ts";
import { cn } from "../lib/styles.ts";
import { Avatar } from "./ui.tsx";

export interface Crumb {
  label: string;
  /** Omitted on the current page, which is the last crumb. */
  to?: string;
}

/** Fills the shell's top bar: breadcrumbs on the left, page actions on the right. */
export function TopBar({ crumbs, actions }: { crumbs: Crumb[]; actions?: ReactNode }) {
  const { copy } = useI18n();
  const slots = useShellSlots();
  return (
    <>
      {slots.crumbs &&
        createPortal(
          <nav aria-label={copy.nav.breadcrumb} className="min-w-0">
            <ol className="flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px] font-medium">
              {crumbs.map((crumb, index) => (
                <Fragment key={`${crumb.label}-${index}`}>
                  {index > 0 && (
                    <li aria-hidden="true" className="text-ink-faint">
                      <ChevronRight className="size-3.5" />
                    </li>
                  )}
                  <li
                    className={
                      crumb.to ? "truncate text-ink-muted" : "truncate font-semibold text-ink"
                    }
                    aria-current={crumb.to ? undefined : "page"}
                  >
                    {crumb.to ? (
                      <Link to={crumb.to} className="rounded-xs hover:text-ink">
                        {crumb.label}
                      </Link>
                    ) : (
                      crumb.label
                    )}
                  </li>
                </Fragment>
              ))}
            </ol>
          </nav>,
          slots.crumbs,
        )}
      {slots.actions && actions && createPortal(actions, slots.actions)}
    </>
  );
}

/** The bot the sidebar's "Bot" section belongs to, linking back to every bot. */
export function SidebarBot({ name, avatar }: { name: string; avatar: string }) {
  const { copy } = useI18n();
  const slots = useShellSlots();
  if (!slots.sidebarBot) {
    return null;
  }
  const rail = slots.sidebarCollapsed;
  return createPortal(
    <Link
      to="/"
      title={rail ? `${name} — ${copy.nav.backToAllBots}` : copy.nav.backToAllBots}
      className={cn(
        "flex items-center gap-2.5 rounded-md border border-line bg-surface-2 px-2 py-1.5 text-[13px] leading-[18px] font-semibold text-ink transition-colors hover:border-line-strong",
        rail && "md:size-9 md:justify-center md:p-0",
      )}
    >
      <Avatar src={avatar} kind="bot" size={24} />
      <span className={cn("min-w-0 flex-1 truncate", rail && "md:hidden")}>{name}</span>
      <ChevronsUpDown
        className={cn("size-4 shrink-0 text-ink-muted", rail && "md:hidden")}
        aria-hidden="true"
      />
      <span className="visually-hidden">{copy.nav.backToAllBots}</span>
    </Link>,
    slots.sidebarBot,
  );
}
