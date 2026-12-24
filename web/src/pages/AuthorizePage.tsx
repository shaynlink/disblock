import { type ReactNode, useEffect, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { useLocation } from "react-router";
import { ApiError, api } from "../api.ts";
import { AccessPicker } from "../components/AccessPicker.tsx";
import { DiscordIcon } from "../components/DiscordIcon.tsx";
import { I18nProvider } from "../components/I18nProvider.tsx";
import { Logo } from "../components/Logo.tsx";
import { ThemeProvider } from "../components/ThemeProvider.tsx";
import { Button, Notice } from "../components/ui.tsx";
import { loginUrl } from "../lib/analytics.ts";
import { givesAccess, suggestedAccess } from "../lib/apiAccess.ts";
import { rememberPendingAuthorization } from "../lib/pendingAuthorization.ts";
import { appButtonClass } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { AuthorizationReview, Bot, GivenAccess } from "../types.ts";

type View =
  | { state: "loading" }
  | { state: "signed-out" }
  | { state: "refused"; message: string; redirectTo?: string }
  | { state: "review"; review: AuthorizationReview; bots: Bot[] }
  | { state: "answered"; approved: boolean };

/**
 * Where an application sends its user to ask for access to their account. The server checks
 * the request, and gives the address to return to with the answer.
 */
export function AuthorizePage() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <main className="flex min-h-dvh flex-col items-center gap-6 bg-surface-0 px-4 py-10 text-ink sm:justify-center">
          <Logo />
          <div className="w-full max-w-[480px] rounded-xl border border-line bg-surface-1 p-6">
            <Authorization />
          </div>
        </main>
      </I18nProvider>
    </ThemeProvider>
  );
}

function Authorization() {
  const { copy } = useI18n();
  const { search } = useLocation();
  const text = copy.authorize;
  const [view, setView] = useState<View>({ state: "loading" });

  useEffect(() => {
    let active = true;
    Promise.all([api.reviewAuthorization(search), api.bots()])
      .then(([review, bots]) => active && setView({ state: "review", review, bots }))
      .catch((failure: unknown) => {
        if (!active) {
          return;
        }
        if (failure instanceof ApiError && failure.status === 401) {
          setView({ state: "signed-out" });
        } else if (failure instanceof ApiError) {
          setView({
            state: "refused",
            message: failure.message,
            redirectTo: failure.redirectTo,
          });
        } else {
          setView({ state: "refused", message: text.failed });
        }
      });
    return () => {
      active = false;
    };
  }, [search, text.failed]);

  switch (view.state) {
    case "loading":
      return (
        <div className="flex justify-center py-12">
          <Loader2 className="size-8 animate-spin text-spark-ink" />
        </div>
      );
    case "signed-out":
      return (
        <Card title={text.signInTitle} description={text.signInDescription}>
          <Button
            onClick={() => {
              rememberPendingAuthorization(search);
              window.location.assign(loginUrl());
            }}
          >
            <DiscordIcon />
            {text.signIn}
          </Button>
        </Card>
      );
    case "refused":
      return (
        <Card title={text.invalidTitle} description={view.message}>
          {/* Never followed on its own: anyone can write the link that led here. */}
          <a href={view.redirectTo ?? "/"} className={appButtonClass("outline")}>
            {view.redirectTo ? text.returnToApp : text.backToDisblock}
          </a>
        </Card>
      );
    case "answered":
      return (
        <Card
          title={view.approved ? text.allowedTitle : text.deniedTitle}
          description={text.answered}
        />
      );
    case "review":
      return (
        <Review
          review={view.review}
          bots={view.bots}
          onAnswer={async (access) => {
            const { redirect_to: redirectTo } = await api.answerAuthorization(
              search,
              access ? { approved: true, ...access } : { approved: false },
            );
            setView({ state: "answered", approved: access !== null });
            window.location.assign(redirectTo);
          }}
        />
      );
  }
}

function Card({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="grid justify-items-start gap-4">
      <h1 className="font-display text-[21px] leading-7 font-[650] tracking-[-0.01em] break-words">
        {title}
      </h1>
      <p className="text-sm text-ink-muted">{description}</p>
      {children}
    </div>
  );
}

function Review({
  review,
  bots,
  onAnswer,
}: {
  review: AuthorizationReview;
  bots: Bot[];
  /** Sends the access given to the application, or `null` to deny it. */
  onAnswer: (access: GivenAccess | null) => Promise<void>;
}) {
  const { copy } = useI18n();
  const text = copy.authorize;
  const [access, setAccess] = useState<GivenAccess>(() => suggestedAccess(review.scopes));
  const [answering, setAnswering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answer = async (given: GivenAccess | null) => {
    setAnswering(true);
    setError(null);
    try {
      await onAnswer(given);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : text.failed);
      setAnswering(false);
    }
  };

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="font-display text-[21px] leading-7 font-[650] tracking-[-0.01em] break-words">
          {text.title(review.client_name)}
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          {text.signedInAs(review.username)}
          {review.client_host && <> · {text.verified(review.client_host)}</>}
        </p>
      </div>
      {!review.client_host && <Notice tone="warning">{text.unverified}</Notice>}
      <AccessPicker
        scopes={review.scopes}
        bots={bots}
        value={access}
        onChange={setAccess}
        disabled={answering}
      />
      <ul className="grid gap-1.5 border-t border-line pt-4 text-xs text-ink-muted">
        <li>{text.never}</li>
        <li>{text.revocable}</li>
        <li className="break-words">
          {review.returns_to ? text.returnsToSite(review.returns_to) : text.returnsToComputer}
        </li>
      </ul>
      {error && <Notice tone="danger">{error}</Notice>}
      {!givesAccess(access) && <p className="text-xs text-ink-muted">{text.chooseOne}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => void answer(null)} disabled={answering}>
          <X />
          {text.deny}
        </Button>
        <Button onClick={() => void answer(access)} disabled={answering || !givesAccess(access)}>
          {answering ? <Loader2 className="animate-spin" /> : <Check />}
          {text.allow}
        </Button>
      </div>
    </div>
  );
}
