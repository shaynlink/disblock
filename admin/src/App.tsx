import { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  FileClock,
  LayoutDashboard,
  Moon,
  ShieldCheck,
  Sun,
  Users,
} from "lucide-react";
import { cn } from "./cn.ts";
import { ADMIN_COPY, ADMIN_LOCALES, I18nContext, persistLocale, readStoredLocale } from "./i18n.ts";
import { AdminPage } from "./pages/AdminPage.tsx";
import { AuditPage } from "./pages/AuditPage.tsx";
import { MarketingPage } from "./pages/MarketingPage.tsx";
import { MonitoringPage } from "./pages/MonitoringPage.tsx";
import { UserDossierPage } from "./pages/UserDossierPage.tsx";
import { UsersPage } from "./pages/UsersPage.tsx";
import type { AdminIdentity, AdminLocale, AdminSection, AdminTheme } from "./types.ts";
import { Segmented, Tag } from "./ui.tsx";

const THEME_STORAGE_KEY = "disblock_admin_theme";

function readStoredTheme(): AdminTheme {
  if (typeof window === "undefined") {
    return "night";
  }
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "day" || saved === "night") {
      return saved;
    }
  } catch {
    // Ignore storage access errors.
  }
  return "night";
}

function persistTheme(theme: AdminTheme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors.
  }
}

function envTone(env: string): "neutral" | "warning" | "danger" {
  if (env === "production") {
    return "danger";
  }
  if (env === "staging") {
    return "warning";
  }
  return "neutral";
}

type ParsedHashRoute =
  | { section: "overview" }
  | { section: "monitoring" }
  | { section: "marketing" }
  | { section: "users" }
  | { section: "users"; userId: string }
  | { section: "audit" };

function parseHashRoute(hash: string): ParsedHashRoute {
  const cleaned = hash.replace(/^#\/?/, "");
  if (cleaned === "monitoring") return { section: "monitoring" };
  if (cleaned === "marketing") return { section: "marketing" };
  if (cleaned === "audit") return { section: "audit" };
  const userMatch = /^users\/([^/]+)$/.exec(cleaned);
  if (userMatch) return { section: "users", userId: userMatch[1]! };
  if (cleaned === "users") return { section: "users" };
  return { section: "overview" };
}

export function App() {
  const [locale, setLocaleState] = useState<AdminLocale>(readStoredLocale);
  const [theme, setThemeState] = useState<AdminTheme>(readStoredTheme);
  const [identity, setIdentity] = useState<AdminIdentity | null>(null);
  const [route, setRoute] = useState<ParsedHashRoute>(() =>
    typeof window === "undefined" ? { section: "overview" } : parseHashRoute(window.location.hash),
  );

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute(window.location.hash));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigateSection = (section: AdminSection) => {
    window.location.hash = `#/${section}`;
  };

  const navigateUser = (userId: string) => {
    window.location.hash = `#/users/${userId}`;
  };

  const setLocale = (next: AdminLocale) => {
    setLocaleState(next);
    persistLocale(next);
  };

  const setTheme = (next: AdminTheme) => {
    setThemeState(next);
    persistTheme(next);
  };

  const copy = ADMIN_COPY[locale];
  const environment = (import.meta.env.VITE_ADMIN_ENV || "local").toLowerCase();
  const envLabel = copy.shell.envLabels[environment] ?? environment;

  const localeOptions = ADMIN_LOCALES.map((value) => ({
    value,
    label: value.toUpperCase(),
  }));

  const themeOptions: Array<{ value: AdminTheme; label: React.ReactNode; title: string }> = [
    { value: "night", label: <Moon aria-hidden="true" />, title: copy.shell.themeNight },
    { value: "day", label: <Sun aria-hidden="true" />, title: copy.shell.themeDay },
  ];

  const navItems: Array<{ section: AdminSection; label: string; icon: React.ReactNode }> = [
    {
      section: "overview",
      label: copy.shell.nav.overview,
      icon: <LayoutDashboard className="size-3.5" aria-hidden="true" />,
    },
    {
      section: "monitoring",
      label: copy.shell.nav.monitoring,
      icon: <Activity className="size-3.5" aria-hidden="true" />,
    },
    {
      section: "marketing",
      label: copy.shell.nav.marketing,
      icon: <BarChart3 className="size-3.5" aria-hidden="true" />,
    },
    {
      section: "users",
      label: copy.shell.nav.users,
      icon: <Users className="size-3.5" aria-hidden="true" />,
    },
    {
      section: "audit",
      label: copy.shell.nav.audit,
      icon: <FileClock className="size-3.5" aria-hidden="true" />,
    },
  ];

  return (
    <I18nContext.Provider value={{ locale, setLocale, copy }}>
      <div
        data-theme={theme}
        className="flex min-h-screen flex-col bg-surface-0 font-sans text-ink"
      >
        <header className="sticky top-0 z-10 border-b border-line bg-surface-1/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-4 px-4 py-3 md:px-8">
            <div className="flex items-center gap-3">
              <svg
                width="26"
                height="26"
                viewBox="0 0 28 28"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect width="28" height="28" rx="6" className="fill-spark" />
                <path
                  d="M7 9.5C7 8.4 7.9 7.5 9 7.5H13V10C13 10.8 13.7 11.5 14.5 11.5C15.3 11.5 16 10.8 16 10V7.5H19C20.1 7.5 21 8.4 21 9.5V19C21 20.1 20.1 21 19 21H9C7.9 21 7 20.1 7 19V9.5Z"
                  className="fill-on-spark"
                />
              </svg>
              <span className="font-display text-base font-bold tracking-[-0.01em]">Disblock</span>
              <Tag tone="outline">
                <ShieldCheck aria-hidden="true" />
                {copy.shell.badge}
              </Tag>
              <Tag tone={envTone(environment)}>{envLabel}</Tag>
            </div>
            <div className="flex items-center gap-3">
              {identity && (
                <span className="hidden text-xs font-medium text-ink-muted sm:inline">
                  {copy.shell.tokenLabel(identity.username, identity.token_label)}
                </span>
              )}
              <Segmented<AdminLocale>
                label={copy.shell.languageGroup}
                value={locale}
                onChange={setLocale}
                options={localeOptions}
              />
              <Segmented<AdminTheme>
                label={copy.shell.themeGroup}
                value={theme}
                onChange={setTheme}
                options={themeOptions}
              />
            </div>
          </div>

          <nav
            aria-label={copy.shell.navLabel}
            className="mx-auto flex max-w-[1160px] flex-nowrap gap-1 overflow-x-auto border-t border-line px-4 py-1.5 md:px-8"
          >
            {navItems.map((item) => {
              const active = route.section === item.section;
              return (
                <a
                  key={item.section}
                  href={`#/${item.section}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
                    active
                      ? "bg-surface-3 text-ink shadow-raise"
                      : "text-ink-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto flex w-full max-w-[1160px] flex-col px-4 pt-8 pb-16 md:px-8 md:pt-10">
          {route.section === "overview" && (
            <AdminPage
              onIdentity={setIdentity}
              onNavigate={navigateSection}
              onOpenUser={navigateUser}
            />
          )}
          {route.section === "monitoring" && <MonitoringPage />}
          {route.section === "marketing" && <MarketingPage onOpenUser={navigateUser} />}
          {route.section === "users" && "userId" in route && (
            <UserDossierPage
              userId={route.userId}
              onBack={() => navigateSection("users")}
              onOpenUser={navigateUser}
            />
          )}
          {route.section === "users" && !("userId" in route) && (
            <UsersPage onOpenUser={navigateUser} />
          )}
          {route.section === "audit" && <AuditPage onOpenUser={navigateUser} />}
        </main>
      </div>
    </I18nContext.Provider>
  );
}
