import { type ReactNode, Suspense, lazy, useEffect, useMemo, useState } from "react";
import {
  Blocks,
  BookOpen,
  Bot,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Moon,
  Settings,
  Sun,
  UserRound,
} from "lucide-react";
import { Link, NavLink, Outlet, useMatch } from "react-router";
import { avatarUrl } from "../api.ts";
import { APP_LOCALES, type AppLocale } from "../lib/i18nCopy.ts";
import { type ShellSlots, ShellSlotsContext } from "../lib/shellSlots.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { type AppTheme, useTheme } from "../lib/useTheme.ts";
import type { User } from "../types.ts";
import { I18nProvider } from "./I18nProvider.tsx";
import { ThemeProvider } from "./ThemeProvider.tsx";
import { Avatar, Segmented, Tag } from "./ui.tsx";

const BlockDocsDialog = lazy(() =>
  import("./BlockDocsDialog.tsx").then((mod) => ({ default: mod.BlockDocsDialog })),
);

/** The Disblock mark: a block with its notch and tab, lime on a dark tile in both themes. */
function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="8" fill="#151713" />
      <path
        transform="translate(0 -0.5)"
        fill="#c6f135"
        d="M8 10a2 2 0 0 1 2-2h2l2 3h4l2-3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2l-2 3h-4l-2-3h-2a2 2 0 0 1-2-2z"
      />
    </svg>
  );
}

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

const NAV_ITEM =
  "flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-sm px-2 text-left text-[13px] leading-[18px] font-medium whitespace-nowrap text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink [&_svg]:size-4 [&_svg]:shrink-0";

function NavSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="contents md:block">
      <h2 className="mt-4 mb-1 hidden px-2 text-[11px] leading-[14px] font-semibold tracking-[0.08em] text-ink-muted uppercase first:mt-1 md:block">
        {title}
      </h2>
      <ul className="flex gap-px md:flex-col">{children}</ul>
    </div>
  );
}

function NavItemLink({ item }: { item: NavItem }) {
  return (
    <li>
      <NavLink
        to={item.to}
        end={item.end}
        className={({ isActive }) =>
          cn(NAV_ITEM, isActive && "bg-surface-3 font-semibold text-ink [&_svg]:text-spark-ink")
        }
      >
        {item.icon}
        {item.label}
      </NavLink>
    </li>
  );
}

function Sidebar({
  user,
  onLogout,
  onOpenDocs,
  botSlot,
}: {
  user: User;
  onLogout: () => void;
  onOpenDocs: () => void;
  botSlot: (node: HTMLElement | null) => void;
}) {
  const { copy, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const bot = useMatch("/bots/:id/*");
  const botId = bot?.params.id;

  const botItems: NavItem[] = botId
    ? [
        { to: `/bots/${botId}`, label: copy.nav.overview, icon: <LayoutDashboard />, end: true },
        { to: `/bots/${botId}/blocks`, label: copy.nav.blocks, icon: <Blocks /> },
        { to: `/bots/${botId}/activity`, label: copy.nav.activity, icon: <History /> },
        { to: `/bots/${botId}/billing`, label: copy.nav.billing, icon: <CreditCard /> },
        { to: `/bots/${botId}/settings`, label: copy.nav.settings, icon: <Settings /> },
      ]
    : [];
  const workspaceItems: NavItem[] = [
    { to: "/", label: copy.nav.bots, icon: <Bot />, end: true },
    { to: "/account", label: copy.nav.account, icon: <UserRound /> },
  ];

  return (
    <aside className="flex min-w-0 flex-col border-b border-line bg-surface-1 md:h-dvh md:border-r md:border-b-0">
      <div className="flex h-[52px] shrink-0 items-center justify-between gap-2 px-4">
        <Link to="/" className="flex items-center gap-2.5 rounded-md text-ink">
          <LogoMark />
          <span className="font-display text-[17px] leading-5 font-bold tracking-[-0.01em]">
            Disblock
          </span>
        </Link>
        <Tag tone="info" title={`${copy.nav.betaLead}${copy.nav.betaBadge}${copy.nav.betaTail}`}>
          {copy.nav.betaBadge}
        </Tag>
      </div>
      <div ref={botSlot} className={cn("px-3", botId ? "pt-1 pb-2" : "hidden")} />
      <nav
        aria-label={copy.nav.main}
        className="flex gap-px overflow-x-auto px-3 pb-2 md:block md:flex-1 md:overflow-y-auto md:py-2"
      >
        {botId && (
          <NavSection title={copy.nav.bot}>
            {botItems.map((item) => (
              <NavItemLink key={item.to} item={item} />
            ))}
          </NavSection>
        )}
        <NavSection title={copy.nav.workspace}>
          {workspaceItems.map((item) => (
            <NavItemLink key={item.to} item={item} />
          ))}
          <li>
            <button type="button" onClick={onOpenDocs} className={NAV_ITEM}>
              <BookOpen />
              {copy.nav.docsAndHelp}
            </button>
          </li>
        </NavSection>
      </nav>
      <div className="hidden shrink-0 flex-col gap-3 border-t border-line px-4 py-3 md:flex">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar src={avatarUrl(user.discord_id, user.avatar)} kind="user" size={28} />
          <span className="min-w-0 flex-1 truncate text-[13px] leading-[18px] font-medium">
            {user.username}
          </span>
          <button
            type="button"
            onClick={onLogout}
            aria-label={copy.nav.signOut}
            title={copy.nav.signOut}
            className={appButtonClass("ghost", "icon", "size-7")}
          >
            <LogOut />
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Segmented<AppLocale>
            label={copy.nav.languageGroup}
            value={locale}
            onChange={setLocale}
            options={APP_LOCALES.map((code) => ({ value: code, label: code.toUpperCase() }))}
          />
          <Segmented<AppTheme>
            label={copy.nav.themeGroup}
            value={theme}
            onChange={setTheme}
            options={[
              {
                value: "night",
                label: <Moon aria-label={copy.nav.themeNight} />,
                title: copy.nav.themeNight,
              },
              {
                value: "day",
                label: <Sun aria-label={copy.nav.themeDay} />,
                title: copy.nav.themeDay,
              },
            ]}
          />
        </div>
      </div>
    </aside>
  );
}

function ShellInner({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { copy } = useI18n();
  const isBotRoute = Boolean(useMatch("/bots/:id/*"));
  const isEditor = Boolean(useMatch("/bots/:id/blocks"));
  const [docsOpen, setDocsOpen] = useState(false);
  const [crumbs, setCrumbs] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [sidebarBot, setSidebarBot] = useState<HTMLElement | null>(null);
  const slots = useMemo<ShellSlots>(
    () => ({ crumbs, actions, sidebarBot }),
    [crumbs, actions, sidebarBot],
  );

  useEffect(() => {
    if (!isBotRoute) {
      document.title = copy.nav.yourBotsTitle;
    }
  }, [copy.nav.yourBotsTitle, isBotRoute]);

  return (
    <ShellSlotsContext.Provider value={slots}>
      <div className="grid min-h-dvh grid-cols-1 bg-surface-0 text-ink md:h-dvh md:grid-cols-[248px_minmax(0,1fr)]">
        <Sidebar
          user={user}
          onLogout={onLogout}
          onOpenDocs={() => setDocsOpen(true)}
          botSlot={setSidebarBot}
        />
        <div className="flex min-h-0 min-w-0 flex-col">
          <header className="flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-line bg-surface-1 pr-4 pl-4 md:pl-8">
            <div ref={setCrumbs} className="min-w-0" />
            <div ref={setActions} className="flex shrink-0 items-center gap-2" />
          </header>
          {isEditor ? (
            <main className="relative flex min-h-[560px] flex-1 flex-col md:min-h-0">
              <Outlet />
            </main>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <main className="mx-auto flex w-full max-w-[1120px] flex-col px-4 pt-8 pb-16 md:px-8 md:pt-10">
                <Outlet />
              </main>
            </div>
          )}
        </div>
      </div>
      <Suspense fallback={null}>
        {docsOpen && <BlockDocsDialog open={docsOpen} onClose={() => setDocsOpen(false)} />}
      </Suspense>
    </ShellSlotsContext.Provider>
  );
}

export function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <I18nProvider>
      <ThemeProvider>
        <ShellInner user={user} onLogout={onLogout} />
      </ThemeProvider>
    </I18nProvider>
  );
}
