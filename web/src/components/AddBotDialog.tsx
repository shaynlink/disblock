import { type FormEvent, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { useNavigate } from "react-router";
import { api } from "../api.ts";
import { cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Bot } from "../types.ts";
import { usePolling } from "../usePolling.ts";
import { InteractionsEndpoint } from "./InteractionsEndpoint.tsx";
import { Button, Dialog, Input, Notice } from "./ui.tsx";

/** How often the endpoint step asks whether Discord has verified the URL. */
const VERIFY_POLL_MS = 3000;

/**
 * Connect a bot in two steps: its token, then the Interactions Endpoint URL,
 * which the dialog only lets the owner finish once Discord has verified it.
 */
export function AddBotDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { copy } = useI18n();
  const text = copy.connectBot;
  const navigate = useNavigate();
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bot, setBot] = useState<Bot | null>(null);
  const verified = Boolean(bot?.interactions_verified_at);

  usePolling(
    async () => {
      if (!bot || verified) {
        return;
      }
      const current = await api.bot(bot.id);
      if (current.interactions_verified_at) {
        setBot(current);
      }
    },
    VERIFY_POLL_MS,
    bot?.id ?? null,
  );

  const close = () => {
    setToken("");
    setError(null);
    setBot(null);
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setBot(await api.addBot(token));
      setToken("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : text.couldNotAdd);
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    if (!bot) {
      return;
    }
    const id = bot.id;
    close();
    await navigate(`/bots/${id}`);
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={text.title}
      description={bot ? text.endpointDescription : text.tokenDescription}
    >
      <ol className="flex items-center gap-2 text-xs font-medium" aria-label={text.title}>
        <StepPill index={1} label={text.stepToken} state={bot ? "done" : "current"} />
        <li className="h-px flex-1 bg-line" aria-hidden="true" />
        <StepPill index={2} label={text.stepEndpoint} state={bot ? "current" : "upcoming"} />
      </ol>

      {bot ? (
        <div className="grid gap-4">
          <InteractionsEndpoint bot={bot} />
          {verified ? (
            <Notice tone="positive">{text.verified}</Notice>
          ) : (
            <p className="flex items-center gap-2 text-sm text-ink-muted" role="status">
              <Loader2 className="size-4 animate-spin" />
              {text.waiting}
            </p>
          )}
          <div className="flex justify-end">
            <Button onClick={() => void finish()} disabled={!verified}>
              {verified && <CheckCircle2 />}
              {text.finish}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>
              {text.tokenStepOneLead}{" "}
              <a
                href="https://discord.com/developers/applications"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
              >
                {text.developerPortal}
                <ExternalLink className="size-3" />
              </a>{" "}
              {text.tokenStepOneTail}
            </li>
            <li>
              {text.tokenStepTwoLead} <span className="font-medium text-foreground">Bot</span>
              {text.tokenStepTwoMiddle}{" "}
              <span className="font-medium text-foreground">Reset Token</span>{" "}
              {text.tokenStepTwoTail}
            </li>
            <li>{text.tokenStepThree}</li>
          </ol>
          <form className="grid gap-3" onSubmit={submit}>
            <label className="grid gap-2 text-sm font-medium">
              {text.tokenLabel}
              <Input
                type="password"
                autoComplete="off"
                placeholder="MTEw…"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                required
              />
            </label>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close}>
                {text.cancel}
              </Button>
              <Button type="submit" disabled={busy || token.trim() === ""}>
                {busy && <Loader2 className="animate-spin" />}
                {busy ? text.connecting : text.connect}
              </Button>
            </div>
          </form>
        </>
      )}
    </Dialog>
  );
}

function StepPill({
  index,
  label,
  state,
}: {
  index: number;
  label: string;
  state: "done" | "current" | "upcoming";
}) {
  return (
    <li
      className={cn(
        "flex items-center gap-1.5",
        state === "upcoming" ? "text-ink-faint" : "text-ink",
      )}
      aria-current={state === "current" ? "step" : undefined}
    >
      <span
        className={cn(
          "grid size-5 place-items-center rounded-full text-[11px]",
          state === "done" && "bg-spark-soft text-spark-ink",
          state === "current" && "bg-ink text-surface-1",
          state === "upcoming" && "bg-surface-3",
        )}
      >
        {state === "done" ? <CheckCircle2 className="size-3.5" /> : index}
      </span>
      {label}
    </li>
  );
}
