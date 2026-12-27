import { type FormEvent, useId, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { api, type BillingStatus } from "../../api.ts";
import { Button, Input, Notice, Panel, PanelBody, PanelHeader } from "../../components/ui.tsx";
import { PLAN_GRID } from "../../data/planGrid.ts";
import { creditCapReached, formatEuros, parseCreditCap } from "../../lib/plan.ts";
import { useI18n } from "../../lib/useI18n.ts";

/** The most credits the bot may spend in a month: its owner sets, changes or removes it. */
export function CreditCapPanel({
  botId,
  billing,
  onChange,
}: {
  botId: string;
  billing: BillingStatus;
  onChange: (billing: BillingStatus) => void;
}) {
  const { locale, copy } = useI18n();
  const text = copy.billing.creditCap;
  const id = useId();
  const cap = billing.monthly_credit_cap_cents;
  const [amount, setAmount] = useState(cap === null ? "" : String(cap / 100));
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const euros = (cents: number) => formatEuros(cents, locale);
  const { block_cents: step, max_cap_cents: max } = PLAN_GRID.credits;
  const parsed = parseCreditCap(amount);
  const invalid = amount.trim() !== "" && parsed === null;
  const spent = euros(billing.credits_spent_cents);

  const store = async (cents: number | null) => {
    setBusy(cents === null ? "remove" : "save");
    setError(null);
    try {
      const updated = await api.setCreditCap(botId, cents);
      setAmount(cents === null ? "" : String(cents / 100));
      onChange(updated);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : text.failed);
    } finally {
      setBusy(null);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (parsed !== null) {
      void store(parsed);
    }
  };

  return (
    <Panel aria-label={text.title}>
      <PanelHeader title={text.title} description={text.description} />
      <PanelBody className="space-y-4">
        {creditCapReached(billing) && <Notice tone="warning">{text.reached}</Notice>}
        <p className="text-sm font-medium tabular-nums">
          {cap === null ? text.spentWithoutCap(spent) : text.spentOfCap(spent, euros(cap))}
        </p>
        <form onSubmit={submit} className="grid gap-1.5">
          <label htmlFor={id} className="text-sm font-medium">
            {text.label}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={id}
              className="max-w-40"
              inputMode="decimal"
              autoComplete="off"
              placeholder={text.placeholder}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              aria-invalid={invalid}
              aria-describedby={`${id}-hint`}
            />
            <Button
              type="submit"
              size="sm"
              disabled={busy !== null || parsed === null || parsed === cap}
            >
              {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}
              {text.save}
            </Button>
            {cap !== null && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void store(null)}
                disabled={busy !== null}
              >
                {busy === "remove" && <Loader2 className="animate-spin" />}
                {text.remove}
              </Button>
            )}
          </div>
          <p
            id={`${id}-hint`}
            className={invalid ? "text-xs text-danger" : "text-xs text-ink-muted"}
          >
            {text.hint(euros(max), euros(step))}
          </p>
        </form>
        {error && <Notice tone="danger">{error}</Notice>}
      </PanelBody>
    </Panel>
  );
}
