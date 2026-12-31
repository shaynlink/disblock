import { type FormEvent, useState } from "react";
import { BadgeCheck, Undo2 } from "lucide-react";
import { adminApi } from "../api.ts";
import { formatDateTime } from "../format.ts";
import { useI18n, useSay } from "../i18n.ts";
import type { Plan, UserBotDetail } from "../types.ts";
import { Button, Dialog, Input, Notice, Select } from "../ui.tsx";

/** Set the plan of a bot without a payment, or give it back its subscription's. */
export function BotPlanDialog({
  bot,
  onClose,
  onChanged,
}: {
  bot: UserBotDetail;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { locale, copy } = useI18n();
  const say = useSay();
  const text = copy.dossier;
  const [plan, setPlan] = useState<Plan>(bot.plan);
  const [note, setNote] = useState(bot.plan_override?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (change: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await change();
      onChanged();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : say("Action failed", "L'action a échoué"),
      );
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => adminApi.setBotPlan(bot.id, plan, note.trim()));
  };

  return (
    <Dialog
      open
      onClose={() => !busy && onClose()}
      title={text.planModalTitle(bot.name)}
      description={text.planModalHint}
      closeLabel={copy.common.close}
    >
      <form onSubmit={submit} className="grid gap-4">
        {bot.plan_override && (
          <p className="text-xs text-ink-muted">
            {text.planSetBy(
              bot.plan_override.admin_username ?? "—",
              formatDateTime(bot.plan_override.created_at, locale),
              bot.plan_override.note,
            )}
          </p>
        )}
        {bot.paid_plan !== "free" && (
          <Notice tone="warning">{text.planStillBilled(copy.plans[bot.paid_plan])}</Notice>
        )}
        <div className="grid gap-1.5">
          <label htmlFor="bot-plan-input" className="text-xs font-medium">
            {text.planLabel}
          </label>
          <Select
            id="bot-plan-input"
            value={plan}
            onChange={(event) => setPlan(event.target.value as Plan)}
          >
            {(Object.keys(copy.plans) as Plan[]).map((value) => (
              <option key={value} value={value}>
                {copy.plans[value]}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="bot-plan-note-input" className="text-xs font-medium">
            {text.planNoteLabel}
          </label>
          <Input
            id="bot-plan-note-input"
            required
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={240}
          />
        </div>
        {error && <Notice tone="danger">{error}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          {bot.plan_override && (
            <Button
              type="button"
              variant="outline"
              className="mr-auto"
              disabled={busy}
              onClick={() => void run(() => adminApi.followBotSubscription(bot.id))}
            >
              <Undo2 />
              {text.planFollowSubscription}
            </Button>
          )}
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            {copy.common.cancel}
          </Button>
          <Button type="submit" disabled={busy || !note.trim()}>
            <BadgeCheck />
            {copy.common.confirm}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
