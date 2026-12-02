import { useEffect, useId } from "react";
import { ArrowLeft, Globe } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { Logo } from "../components/Logo.tsx";
import {
  LANDING_COPY,
  LEGAL_COPY,
  LOCALE_META,
  type Locale,
  SUPPORTED_LOCALES,
  isLocale,
  publicRoutePath,
} from "../data/landingData.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { DEFAULT_THEME } from "../lib/useTheme.ts";
import { LEGAL_ENTITY, LEGAL_HOSTS } from "../data/legalEntity.ts";

export interface LegalPageProps {
  locale: Locale;
  kind: "privacy" | "terms" | "legal";
}

export function LegalPage({ locale, kind }: LegalPageProps) {
  const navCopy = LANDING_COPY[locale];
  const legal = LEGAL_COPY[locale];
  const doc = legal[kind];
  const entityLabels =
    locale === "fr"
      ? {
          title: "Informations sur l'éditeur",
          publisher: "Éditeur",
          legalForm: "Forme juridique",
          address: "Adresse du siège",
          registration: "Immatriculation / TVA",
          contact: "Contact",
          director: "Directeur de publication",
          mediator: "Médiateur de la consommation",
          hosts: "Hébergeurs techniques",
        }
      : {
          title: "Publisher information",
          publisher: "Publisher",
          legalForm: "Legal form",
          address: "Registered address",
          registration: "Registration / VAT",
          contact: "Contact",
          director: "Publication director",
          mediator: "Consumer mediator",
          hosts: "Technical hosts",
        };
  const navigate = useNavigate();
  const langSelectId = useId();

  useEffect(() => {
    syncDocumentSeo(locale, kind);
  }, [locale, kind]);

  const onLocaleChange = (nextValue: string) => {
    if (!isLocale(nextValue) || nextValue === locale) {
      return;
    }
    void navigate(publicRoutePath(nextValue, kind));
  };

  const footerLinks = [
    { kind: "legal" as const, label: navCopy.nav.legal },
    { kind: "privacy" as const, label: navCopy.nav.privacy },
    { kind: "terms" as const, label: navCopy.nav.terms },
  ];

  return (
    <div
      data-theme={DEFAULT_THEME}
      className="flex min-h-screen flex-col bg-surface-0 font-sans text-ink"
    >
      <header className="sticky top-0 z-40 border-b border-line bg-surface-0/85 backdrop-blur-md">
        <a href="#main-heading" className="skip-link visually-hidden">
          {navCopy.a11y.skipToContent}
        </a>

        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to={publicRoutePath(locale, "landing")} className="rounded-md">
            <Logo />
          </Link>

          <nav aria-label={navCopy.a11y.primaryNav} className="flex items-center gap-2">
            <div className="relative flex items-center">
              <label htmlFor={langSelectId} className="visually-hidden">
                {navCopy.a11y.languageLabel}
              </label>
              <Globe
                className="pointer-events-none absolute left-2.5 size-3.5 text-ink-muted"
                aria-hidden="true"
              />
              <select
                id={langSelectId}
                value={locale}
                onChange={(event) => onLocaleChange(event.target.value)}
                className="h-8 cursor-pointer rounded-md border border-line bg-surface-1 pr-3 pl-8 text-xs font-medium text-ink transition-colors hover:border-line-strong"
              >
                {SUPPORTED_LOCALES.map((code) => (
                  <option key={code} value={code}>
                    {LOCALE_META[code].label}
                  </option>
                ))}
              </select>
            </div>

            <Link
              to={publicRoutePath(locale, "landing")}
              className={appButtonClass("outline", "sm")}
            >
              <ArrowLeft aria-hidden="true" />
              <span className="hidden sm:inline">{legal.backToHome}</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-14 pb-20 sm:px-6 sm:pt-20">
        <nav aria-label={navCopy.a11y.footerNav} className="mb-10">
          <ul className="inline-flex gap-0.5 rounded-md border border-line bg-surface-1 p-0.5">
            {footerLinks.map((link) => (
              <li key={link.kind}>
                <Link
                  to={publicRoutePath(locale, link.kind)}
                  aria-current={kind === link.kind ? "page" : undefined}
                  className={cn(
                    "inline-flex h-7 items-center rounded-sm px-3 text-xs font-medium transition-colors",
                    kind === link.kind
                      ? "bg-surface-3 text-ink shadow-raise"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <h1
          id="main-heading"
          tabIndex={-1}
          className="font-display text-[34px] leading-[1.1] font-bold tracking-[-0.03em] text-ink sm:text-[44px]"
        >
          {doc.title}
        </h1>
        <p className="mt-3 text-[13px] text-ink-faint">{doc.updatedLabel}</p>
        <p className="mt-6 text-base leading-relaxed text-ink-muted sm:text-[17px]">{doc.intro}</p>

        {kind === "legal" && (
          <section className="mt-10 rounded-xl border border-line bg-surface-1 p-6">
            <h2 className="text-base font-semibold text-ink">{entityLabels.title}</h2>
            <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[11rem_1fr]">
              <dt className="text-ink-muted">{entityLabels.publisher}</dt>
              <dd>{LEGAL_ENTITY.publisher}</dd>
              <dt className="text-ink-muted">{entityLabels.legalForm}</dt>
              <dd>{LEGAL_ENTITY.legalForm}</dd>
              <dt className="text-ink-muted">{entityLabels.address}</dt>
              <dd>{LEGAL_ENTITY.registeredAddress}</dd>
              <dt className="text-ink-muted">{entityLabels.registration}</dt>
              <dd>
                {LEGAL_ENTITY.registration} · {LEGAL_ENTITY.vatNumber}
              </dd>
              <dt className="text-ink-muted">{entityLabels.contact}</dt>
              <dd>
                {LEGAL_ENTITY.contactEmail} · {LEGAL_ENTITY.phone}
              </dd>
              <dt className="text-ink-muted">{entityLabels.director}</dt>
              <dd>{LEGAL_ENTITY.publicationDirector}</dd>
              <dt className="text-ink-muted">{entityLabels.mediator}</dt>
              <dd>{LEGAL_ENTITY.consumerMediator}</dd>
              <dt className="text-ink-muted">{entityLabels.hosts}</dt>
              <dd>{LEGAL_HOSTS.join("; ")}</dd>
            </dl>
          </section>
        )}

        <div className="mt-12 divide-y divide-line border-t border-line">
          {doc.sections.map((section) => (
            <section key={section.heading} className="py-8">
              <h2 className="font-display text-xl leading-7 font-semibold tracking-[-0.01em] text-ink">
                {section.heading}
              </h2>
              <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-ink-muted">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {section.bullets && (
                  <ul className="list-disc space-y-1.5 pl-5 marker:text-ink-faint">
                    {section.bullets.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ))}
        </div>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-6">
          <p className="text-sm text-ink-muted">{navCopy.footer.tagline}</p>
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            {SUPPORTED_LOCALES.map((code) => (
              <li key={code}>
                <Link
                  to={publicRoutePath(code, kind)}
                  aria-current={code === locale ? "page" : undefined}
                  className={cn(
                    "transition-colors hover:text-ink",
                    code === locale ? "font-semibold text-ink" : "text-ink-muted",
                  )}
                >
                  {LOCALE_META[code].label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </footer>
    </div>
  );
}
