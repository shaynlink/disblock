import { latestRelease } from "../data/releasePosts.ts";
import { ReleaseBell } from "./ReleaseBell.tsx";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Blocks,
  BookOpen,
  Bot,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Rocket,
  Settings,
  Sun,
  UserRound,
} from "lucide-react";
import { Link, NavLink, Outlet, useMatch } from "react-router";
import { avatarUrl } from "../api.ts";
import { publicRoutePath } from "../data/publicRoutes.ts";
import { SUPPORT_DISCORD_URL } from "../data/supportLinks.ts";
import { APP_LOCALES, type AppLocale } from "../lib/i18nCopy.ts";
import { UserContext } from "../lib/session.ts";
import { type ShellSlots, ShellSlotsContext } from "../lib/shellSlots.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { type AppTheme, useTheme } from "../lib/useTheme.ts";
import type { User } from "../types.ts";
import { CommunityLink } from "./CommunityLink.tsx";
import { I18nProvider } from "./I18nProvider.tsx";
import { LogoMark } from "./Logo.tsx";
import { ThemeProvider } from "./ThemeProvider.tsx";
import { Avatar, Segmented } from "./ui.tsx";
import { Tag } from "./Tag.tsx";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

const NAV_ITEM =
  "flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-sm px-2 text-left text-[13px] leading-[18px] font-medium whitespace-nowrap text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink [&_svg]:size-4 [&_svg]:shrink-0";

/** Icon-only nav items, from the md breakpoint up, when the sidebar is a rail. */
const NAV_ITEM_RAIL = "md:mx-auto md:size-9 md:justify-center md:px-0";

function NavSection({
  title,
  collapsed,
  divided = false,
  children,
}: {
  title: string;
  collapsed: boolean;
  /** Draws a rule above the section in the rail, where titles are hidden. */
  divided?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("contents md:block", !collapsed && "md:not-first:mt-5")}>
      <h2
        className={cn(
          "my-1 hidden px-2 text-[11px] leading-[14px] font-semibold tracking-[0.08em] text-ink-muted uppercase",
          collapsed ? "md:sr-only" : "md:block",
        )}
      >
        {title}
      </h2>
      {collapsed && divided && (
        <hr className="mx-2 my-2 hidden border-line md:block" aria-hidden="true" />
      )}
      <ul className="flex gap-px md:flex-col">{children}</ul>
    </div>
  );
}

function NavItemLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  return (
    <li>
      <NavLink
        to={item.to}
        end={item.end}
        title={collapsed ? item.label : undefined}
        className={({ isActive }) =>
          cn(
            NAV_ITEM,
            collapsed && NAV_ITEM_RAIL,
            isActive && "bg-surface-3 font-semibold text-ink [&_svg]:text-spark-ink",
          )
        }
      >
        {item.icon}
        <span className={cn(collapsed && "md:sr-only")}>{item.label}</span>
      </NavLink>
    </li>
  );
}

function Sidebar({
  user,
  onLogout,
  botSlot,
  collapsed,
}: {
  user: User;
  onLogout: () => void;
  botSlot: (node: HTMLElement | null) => void;
  /** Icon rail from the md breakpoint up; the mobile top bar is unchanged. */
  collapsed: boolean;
}) {
  const { copy, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const bot = useMatch("/bots/:id/*");
  const botId = bot?.params.id;

  const botItems: NavItem[] = botId
    ? [
        { to: `/bots/${botId}`, label: copy.nav.overview, icon: <LayoutDashboard />, end: true },
        { to: `/bots/${botId}/blocks`, label: copy.nav.blocks, icon: <Blocks /> },
        { to: `/bots/${botId}/environments`, label: copy.nav.environments, icon: <Rocket /> },
        { to: `/bots/${botId}/activity`, label: copy.nav.activity, icon: <Activity /> },
        { to: `/bots/${botId}/settings`, label: copy.nav.settings, icon: <Settings /> },
        { to: `/bots/${botId}/billing`, label: copy.nav.billing, icon: <CreditCard /> },
      ]
    : [];
  const localeOptions = APP_LOCALES.map((code) => ({ value: code, label: code.toUpperCase() }));
  const themeOptions: Array<{ value: AppTheme; label: ReactNode; title: string }> = [
    {
      value: "night",
      label: <Moon aria-label={copy.nav.themeNight} />,
      title: copy.nav.themeNight,
    },
    { value: "day", label: <Sun aria-label={copy.nav.themeDay} />, title: copy.nav.themeDay },
  ];
  const workspaceItems: NavItem[] = [
    { to: "/", label: copy.nav.bots, icon: <Bot />, end: true },
    { to: "/account", label: copy.nav.account, icon: <UserRound /> },
  ];

  return (
    <aside className="flex min-w-0 flex-col border-b border-line bg-surface-1 md:h-dvh md:border-r md:border-b-0">
      <div
        className={cn(
          "flex h-[52px] shrink-0 items-center justify-between gap-2 px-4",
          collapsed && "md:justify-center md:px-0",
        )}
      >
        <Link
          to="/"
          title={collapsed ? "Disblock" : undefined}
          className="flex items-center gap-2.5 rounded-md text-ink"
        >
          <LogoMark />
          <span
            className={cn(
              "font-display text-[17px] leading-5 font-bold tracking-[-0.01em]",
              collapsed && "md:sr-only",
            )}
          >
            Disblock
          </span>
        </Link>
        <ReleaseBell locale={locale} className="ml-auto md:hidden" />
        <Tag
          tone="info"
          title={`${copy.nav.betaLead}${copy.nav.betaBadge}${copy.nav.betaTail}`}
          className={cn(collapsed && "md:hidden")}
        >
          {copy.nav.betaBadge}
        </Tag>
      </div>
      <div
        ref={botSlot}
        className={cn(
          "px-3",
          botId ? "pt-1 pb-2" : "hidden",
          collapsed && "md:flex md:justify-center md:px-0",
        )}
      />
      <nav
        aria-label={copy.nav.main}
        className={cn(
          "flex gap-px overflow-x-auto px-3 pb-2 md:block md:flex-1 md:overflow-y-auto md:py-2",
          collapsed && "md:px-0",
        )}
      >
        {botId && (
          <NavSection title={copy.nav.bot} collapsed={collapsed}>
            {botItems.map((item) => (
              <NavItemLink key={item.to} item={item} collapsed={collapsed} />
            ))}
          </NavSection>
        )}
        <NavSection title={copy.nav.workspace} collapsed={collapsed} divided={Boolean(botId)}>
          {workspaceItems.map((item) => (
            <NavItemLink key={item.to} item={item} collapsed={collapsed} />
          ))}
          <li>
            <Link
              to={publicRoutePath(locale, "help")}
              title={collapsed ? copy.nav.docsAndHelp : undefined}
              className={cn(NAV_ITEM, collapsed && NAV_ITEM_RAIL)}
            >
              <BookOpen />
              <span className={cn(collapsed && "md:sr-only")}>{copy.nav.docsAndHelp}</span>
            </Link>
          </li>
          {latestRelease && (
            <li className="hidden md:block">
              <ReleaseBell
                locale={locale}
                expanded={!collapsed}
                className={cn(NAV_ITEM, collapsed ? NAV_ITEM_RAIL : "justify-start")}
              />
            </li>
          )}
          {SUPPORT_DISCORD_URL && (
            <li>
              <CommunityLink
                locale={locale}
                source="app_sidebar"
                label={collapsed ? "icon" : "name"}
                className={cn(NAV_ITEM, collapsed && NAV_ITEM_RAIL)}
              />
            </li>
          )}
        </NavSection>
      </nav>
      {collapsed && (
        <div className="hidden shrink-0 flex-col items-center gap-2 border-t border-line py-3 md:flex">
          <Segmented<AppLocale>
            label={copy.nav.languageGroup}
            value={locale}
            onChange={setLocale}
            orientation="vertical"
            options={localeOptions}
          />
          <Segmented<AppTheme>
            label={copy.nav.themeGroup}
            value={theme}
            onChange={setTheme}
            orientation="vertical"
            options={themeOptions}
          />
          <button
            type="button"
            onClick={onLogout}
            aria-label={copy.nav.signOut}
            title={copy.nav.signOut}
            className={appButtonClass("ghost", "icon", "size-8")}
          >
            <LogOut />
          </button>
          <span title={user.username}>
            <Avatar src={avatarUrl(user.discord_id, user.avatar)} kind="user" size={28} />
          </span>
        </div>
      )}
      <div
        className={cn(
          "hidden shrink-0 flex-col gap-3 border-t border-line px-4 py-3",
          collapsed ? "md:hidden" : "md:flex",
        )}
      >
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
            options={localeOptions}
          />
          <Segmented<AppTheme>
            label={copy.nav.themeGroup}
            value={theme}
            onChange={setTheme}
            options={themeOptions}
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
  const [crumbs, setCrumbs] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [sidebarBot, setSidebarBot] = useState<HTMLElement | null>(null);
  const [editorSidebarExpanded, setEditorSidebarExpanded] = useState(false);
  const sidebarCollapsed = isEditor && !editorSidebarExpanded;
  const slots = useMemo<ShellSlots>(
    () => ({ crumbs, actions, sidebarBot, sidebarCollapsed }),
    [crumbs, actions, sidebarBot, sidebarCollapsed],
  );

  useEffect(() => {
    if (!isBotRoute) {
      document.title = copy.nav.yourBotsTitle;
    }
  }, [copy.nav.yourBotsTitle, isBotRoute]);

  return (
    <UserContext.Provider value={user}>
      <ShellSlotsContext.Provider value={slots}>
        <div
          className={cn(
            "grid min-h-dvh grid-cols-1 bg-surface-0 text-ink md:h-dvh",
            sidebarCollapsed
              ? "md:grid-cols-[56px_minmax(0,1fr)]"
              : "md:grid-cols-[248px_minmax(0,1fr)]",
          )}
        >
          <Sidebar
            user={user}
            onLogout={onLogout}
            botSlot={setSidebarBot}
            collapsed={sidebarCollapsed}
          />
          <div className="flex min-h-0 min-w-0 flex-col">
            <header
              className={cn(
                "flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-line bg-surface-1 pr-4 pl-4",
                isEditor ? "md:pl-2" : "md:pl-8",
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                {isEditor && (
                  <button
                    type="button"
                    onClick={() => setEditorSidebarExpanded((expanded) => !expanded)}
                    aria-label={
                      sidebarCollapsed ? copy.nav.expandSidebar : copy.nav.collapseSidebar
                    }
                    title={sidebarCollapsed ? copy.nav.expandSidebar : copy.nav.collapseSidebar}
                    aria-expanded={!sidebarCollapsed}
                    className={appButtonClass("ghost", "icon", "hidden size-8 md:inline-flex")}
                  >
                    {sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
                  </button>
                )}
                <div ref={setCrumbs} className="min-w-0" />
              </div>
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
      </ShellSlotsContext.Provider>
    </UserContext.Provider>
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
