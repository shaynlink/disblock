import { type ReactNode, Suspense, lazy, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Blocks,
  BookOpen,
  Bot,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Settings,
  UserRound,
} from "lucide-react";
import { Link, NavLink, Outlet, useMatch } from "react-router";
import { avatarUrl } from "../api.ts";
import { APP_LOCALES } from "../lib/i18nCopy.ts";
import { cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { User } from "../types.ts";
import { I18nProvider } from "./I18nProvider.tsx";
import { Logo } from "./Logo.tsx";
import { Button } from "./ui.tsx";

const BlockDocsDialog = lazy(() =>
  import("./BlockDocsDialog.tsx").then((mod) => ({ default: mod.BlockDocsDialog })),
);

export { Logo };

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

function Sidebar({ user }: { user: User }) {
  const { copy } = useI18n();
  const bot = useMatch("/bots/:id/*");
  const botId = bot?.params.id;

  const items: NavItem[] = botId
    ? [
        { to: `/bots/${botId}`, label: copy.nav.overview, icon: <LayoutDashboard />, end: true },
        { to: `/bots/${botId}/blocks`, label: copy.nav.blocks, icon: <Blocks /> },
        { to: `/bots/${botId}/activity`, label: copy.nav.activity, icon: <History /> },
        { to: `/bots/${botId}/billing`, label: copy.nav.billing, icon: <CreditCard /> },
        { to: `/bots/${botId}/settings`, label: copy.nav.settings, icon: <Settings /> },
      ]
    : [
        { to: "/", label: copy.nav.bots, icon: <Bot />, end: true },
        { to: "/account", label: copy.nav.account, icon: <UserRound /> },
      ];

  return (
    <aside className="flex shrink-0 flex-col rounded-xl border bg-card shadow-sm md:sticky md:top-0 md:h-full md:w-64">
      <div className="flex items-center justify-between border-b p-4">
        <span className="text-lg font-bold">
          {botId ? copy.nav.botManagement : copy.nav.dashboard}
        </span>
        {botId && (
          <Link
            to="/"
            className="rounded-lg p-2 transition-colors hover:bg-accent"
            aria-label={copy.nav.backToAllBots}
          >
            <ArrowLeft className="size-5" />
          </Link>
        )}
      </div>
      <nav className="flex-1 p-3">
        <h3 className="mb-2 hidden px-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase md:block">
          {botId ? copy.nav.bot : copy.nav.main}
        </h3>
        <ul className="flex gap-1 overflow-x-auto md:flex-col">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors [&_svg]:size-4",
                    isActive ? "bg-primary text-primary-foreground" : "hover:bg-accent",
                  )
                }
              >
                {item.icon}
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="hidden border-t p-3 md:block">
        <div className="flex items-center gap-3 rounded-lg bg-muted px-3 py-2">
          <img
            className="size-8 rounded-full bg-background"
            src={avatarUrl(user.discord_id, user.avatar)}
            alt=""
          />
          <span className="truncate text-sm font-medium">{user.username}</span>
        </div>
      </div>
    </aside>
  );
}

function ShellInner({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { locale, setLocale, copy } = useI18n();
  const isBotRoute = Boolean(useMatch("/bots/:id/*"));
  const [docsOpen, setDocsOpen] = useState(false);

  useEffect(() => {
    if (!isBotRoute) {
      document.title = copy.nav.yourBotsTitle;
    }
  }, [copy.nav.yourBotsTitle, isBotRoute]);

  return (
    <div className="flex min-h-screen flex-col gap-2.5 p-2.5 md:h-screen">
      <header className="sticky top-0 z-40 rounded-xl border bg-white">
        <div className="flex items-center justify-between px-6 py-4">
          <Link to="/">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label={copy.nav.languageGroup}
              className="inline-flex rounded-lg border bg-muted/40 p-0.5"
            >
              {APP_LOCALES.map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={locale === code}
                  onClick={() => setLocale(code)}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-1 text-xs font-semibold uppercase transition-colors",
                    locale === code
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => setDocsOpen(true)}>
              <BookOpen className="size-4" aria-hidden="true" />
              {copy.nav.docsAndHelp}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onLogout}
              aria-label={copy.nav.signOut}
              title={copy.nav.signOut}
            >
              <LogOut />
            </Button>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
        <Sidebar user={user} />
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto rounded-xl p-1">
          <div className="mb-2 flex items-start gap-2 rounded-xl border bg-yellow-100 px-6 py-3 text-sm shadow-sm">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <p>
              {copy.nav.betaLead}
              <span className="font-semibold">{copy.nav.betaBadge}</span>
              {copy.nav.betaTail}
            </p>
          </div>
          <main className="mx-auto flex w-full max-w-6xl min-h-0 flex-1 flex-col px-4 py-6">
            <Outlet />
          </main>
        </div>
      </div>
      <Suspense fallback={null}>
        {docsOpen && <BlockDocsDialog open={docsOpen} onClose={() => setDocsOpen(false)} />}
      </Suspense>
    </div>
  );
}

export function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <I18nProvider>
      <ShellInner user={user} onLogout={onLogout} />
    </I18nProvider>
  );
}
