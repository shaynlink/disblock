import { type ReactNode, useEffect } from "react";
import { Link } from "react-router";
import { PublicHero, PublicLayout, SiteBlock } from "../components/PublicSite.tsx";
import { LEGAL_COPY } from "../data/legalCopy.ts";
import { LEGAL_ENTITY, LEGAL_HOSTS } from "../data/legalEntity.ts";
import { type LegalPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { SITE_COPY } from "../data/siteCopy.ts";
import { CONTACT_EMAIL } from "../data/supportLinks.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { cn } from "../lib/styles.ts";
import { pairText, translated } from "../i18n/catalog.ts";
import { sayIn } from "../lib/say.ts";

export interface LegalPageProps {
  locale: Locale;
  kind: LegalPageKind;
  signedIn?: boolean;
}

const SECTION =
  "grid gap-x-12 gap-y-4 border-t border-line-strong py-10 grid-cols-1 lg:grid-cols-[18rem_minmax(0,1fr)]";
const SECTION_HEADING =
  "font-display text-[22px] leading-[1.15] font-bold tracking-[-0.02em] text-balance text-ink";

function EmailLink({ email }: { email: string }) {
  return (
    <a href={`mailto:${email}`} className="font-medium text-ink underline underline-offset-4">
      {email}
    </a>
  );
}

/** `/legal`, `/privacy` and `/terms`. */
export function LegalPage({ locale, kind, signedIn = false }: LegalPageProps) {
  const { nav } = translated(SITE_COPY, "site", locale).landing;
  const legal = translated(LEGAL_COPY, "legal", locale);
  const doc = legal[kind];
  const say = sayIn(locale);
  const entityLabels = {
    title: say("Publisher information", "Informations sur l'éditeur"),
    publisher: say("Publisher", "Éditeur"),
    legalForm: say("Legal form", "Forme juridique"),
    address: say("Registered address", "Adresse du siège"),
    registration: say("Registration / VAT", "Immatriculation / TVA"),
    director: say("Publication director", "Directeur de publication"),
    contact: say("Contact", "Contact"),
    hosts: say("Technical hosts", "Hébergeurs techniques"),
  };
  const entity: Array<{ term: string; value: ReactNode }> = [
    { term: entityLabels.publisher, value: pairText(LEGAL_ENTITY.publisher, locale) },
    { term: entityLabels.legalForm, value: pairText(LEGAL_ENTITY.legalForm, locale) },
    { term: entityLabels.address, value: pairText(LEGAL_ENTITY.registeredAddress, locale) },
    {
      term: entityLabels.registration,
      value: `${pairText(LEGAL_ENTITY.registration, locale)} · ${pairText(LEGAL_ENTITY.vatNumber, locale)}`,
    },
    { term: entityLabels.director, value: pairText(LEGAL_ENTITY.publicationDirector, locale) },
    ...(CONTACT_EMAIL
      ? [{ term: entityLabels.contact, value: <EmailLink email={CONTACT_EMAIL} /> }]
      : []),
    {
      term: entityLabels.hosts,
      value: LEGAL_HOSTS.map((host) => pairText(host, locale)).join(locale === "fr" ? " ; " : "; "),
    },
  ];
  const documents = [
    { kind: "legal" as const, label: nav.legal },
    { kind: "privacy" as const, label: nav.privacy },
    { kind: "terms" as const, label: nav.terms },
  ];

  useEffect(() => {
    syncDocumentSeo(locale, kind, { title: doc.seoTitle, description: doc.seoDescription });
  }, [locale, kind, doc]);

  return (
    <PublicLayout locale={locale} page={kind} signedIn={signedIn}>
      <PublicHero
        tone="slate"
        title={doc.title}
        subtitle={doc.intro}
        before={
          <nav aria-label={legal.documentsNav}>
            <ul className="flex flex-wrap gap-1.5">
              {documents.map((item) => (
                <li key={item.kind}>
                  <Link
                    to={publicRoutePath(locale, item.kind)}
                    aria-current={kind === item.kind ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-9 items-center rounded-lg px-3.5 text-sm font-medium transition-colors",
                      kind === item.kind
                        ? "bg-white text-[#151713]"
                        : "text-ink hover:bg-surface-2",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        }
      >
        <p className="mt-6 text-sm text-ink-faint">{doc.updatedLabel}</p>
      </PublicHero>

      <SiteBlock above="slate" label={doc.title}>
        {kind === "legal" && (
          <section className="mb-14 rounded-2xl bg-surface-1 p-6 sm:p-8">
            <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
              {entityLabels.title}
            </h2>
            <dl className="mt-5 grid gap-x-8 gap-y-3 text-[15px] leading-relaxed sm:grid-cols-[13rem_1fr]">
              {entity.map((row) => (
                <div key={row.term} className="contents">
                  <dt className="text-ink-muted">{row.term}</dt>
                  <dd className="max-sm:mb-2">{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {doc.sections.map((section) => (
          <section key={section.heading} className={SECTION}>
            <h2 className={SECTION_HEADING}>{section.heading}</h2>
            <div className="max-w-[68ch] space-y-4 text-base leading-relaxed text-ink-muted">
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.bullets && (
                <ul className="list-disc space-y-2 pl-5 marker:text-ink-faint">
                  {section.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        ))}

        {kind === "privacy" && CONTACT_EMAIL && (
          <section className={SECTION}>
            <h2 className={SECTION_HEADING}>{legal.privacyContact.heading}</h2>
            <p className="max-w-[68ch] text-base leading-relaxed text-ink-muted">
              {legal.privacyContact.text} <EmailLink email={CONTACT_EMAIL} />
            </p>
          </section>
        )}
      </SiteBlock>
    </PublicLayout>
  );
}
