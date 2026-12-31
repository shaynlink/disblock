import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Ban,
  CheckCircle2,
  Coins,
  Download,
  Loader2,
  OctagonPause,
  Play,
  Save,
  UserCheck,
} from "lucide-react";
import { adminApi, formatCount } from "../api.ts";
import { discordAvatarUrl, formatDateTime, formatEuros } from "../format.ts";
import { useI18n, useSay } from "../i18n.ts";
import type { UserBotDetail, UserDossier } from "../types.ts";
import { BotPlanDialog } from "./BotPlanDialog.tsx";
import {
  Button,
  Dialog,
  Input,
  MetricCard,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Tag,
  Textarea,
} from "../ui.tsx";
import {
  auditAction,
  loggedTrigger,
  savedText,
  serverSentence,
  serverWord,
} from "../serverTexts.ts";

export function UserDossierPage({
  userId,
  onBack,
  onOpenUser,
}: {
  userId: string;
  onBack: () => void;
  onOpenUser: (id: string) => void;
}) {
  const { locale, copy } = useI18n();
  const say = useSay();
  const text = copy.dossier;

  const [dossier, setDossier] = useState<UserDossier | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [banOpen, setBanOpen] = useState(false);
  const [banReason, setBanReason] = useState("");
  const [creditOpen, setCreditOpen] = useState(false);
  const [creditDeltaCents, setCreditDeltaCents] = useState(500);
  const [creditNote, setCreditNote] = useState("");
  const [planBot, setPlanBot] = useState<UserBotDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "positive" | "danger"; message: string } | null>(
    null,
  );

  const load = useCallback(async () => {
    setBusy("load");
    try {
      const data = await adminApi.userDossier(userId);
      setDossier(data);
      setNoteDraft(data.admin_note ?? "");
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not load user dossier", "Impossible de charger le dossier du compte"),
      });
    } finally {
      setBusy(null);
    }
  }, [userId, say]);

  useEffect(() => {
    let active = true;
    adminApi.userDossier(userId).then(
      (data) => {
        if (!active) return;
        setDossier(data);
        setNoteDraft(data.admin_note ?? "");
      },
      (failure: unknown) => {
        if (active) {
          setNotice({
            tone: "danger",
            message:
              failure instanceof Error
                ? failure.message
                : say("Could not load user dossier", "Impossible de charger le dossier du compte"),
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [userId, say]);

  const runAction = async (key: string, fn: () => Promise<void>, successMsg?: string) => {
    setBusy(key);
    setNotice(null);
    try {
      await fn();
      if (successMsg) {
        setNotice({ tone: "positive", message: successMsg });
      }
      await load();
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error ? failure.message : say("Action failed", "L'action a échoué"),
      });
    } finally {
      setBusy(null);
    }
  };

  const submitBan = async (e: FormEvent) => {
    e.preventDefault();
    await runAction("ban", async () => {
      await adminApi.banUser(userId, banReason.trim());
      setBanOpen(false);
      setBanReason("");
    });
  };

  const submitCredits = async (e: FormEvent) => {
    e.preventDefault();
    await runAction("credits", async () => {
      await adminApi.adjustUserCredits(userId, creditDeltaCents, creditNote.trim());
      setCreditOpen(false);
      setCreditNote("");
    });
  };

  return (
    <div className="grid gap-6">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft />
          {text.backToUsers}
        </Button>
      </div>

      <PageHeader
        eyebrow={dossier ? `${text.discordIdLabel}: ${dossier.discord_id}` : undefined}
        title={
          dossier ? (
            <span className="flex flex-wrap items-center gap-3">
              <img
                src={discordAvatarUrl(dossier.discord_id, dossier.avatar)}
                alt=""
                width={40}
                height={40}
                className="size-10 rounded-full border border-line bg-surface-2 object-cover"
              />
              <span>{dossier.username}</span>
              <Tag tone={dossier.banned_at ? "danger" : dossier.admitted_at ? "accent" : "warning"}>
                {dossier.banned_at
                  ? copy.users.accountStates.banned
                  : dossier.admitted_at
                    ? copy.users.accountStates.active
                    : copy.users.accountStates.waitlisted}
              </Tag>
            </span>
          ) : (
            text.titleFallback
          )
        }
        description={
          dossier ? (
            <span>
              {text.createdLabel}: {formatDateTime(dossier.created_at, locale)}
              {dossier.waitlist_position != null &&
                ` · ${text.waitlistPos(formatCount(dossier.waitlist_position, locale))}`}
              {dossier.banned_at && dossier.ban_reason && ` · ${dossier.ban_reason}`}
            </span>
          ) : undefined
        }
        action={
          dossier && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void adminApi.downloadUserDossier(userId, "json")}
              >
                <Download />
                {text.exportJson}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void adminApi.downloadUserDossier(userId, "csv")}
              >
                <Download />
                {text.exportCsv}
              </Button>
              {!dossier.admitted_at && !dossier.banned_at && (
                <Button
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void runAction("admit", () => adminApi.admitUser(userId))}
                >
                  <UserCheck />
                  {text.admitUser}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() => {
                  setCreditDeltaCents(500);
                  setCreditNote("");
                  setCreditOpen(true);
                }}
              >
                <Coins />
                {text.adjustCredits}
              </Button>
              {dossier.banned_at ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void runAction("unban", () => adminApi.unbanUser(userId))}
                >
                  <CheckCircle2 />
                  {text.unbanUser}
                </Button>
              ) : (
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => {
                    setBanReason("");
                    setBanOpen(true);
                  }}
                >
                  <Ban />
                  {text.banUser}
                </Button>
              )}
            </div>
          )
        }
      />

      {notice && <Notice tone={notice.tone}>{notice.message}</Notice>}

      {!dossier ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-8 animate-spin text-spark-ink" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label={text.walletTitle}
              value={formatEuros(dossier.billing.balance_cents, locale)}
              hint={
                dossier.billing.stripe_customer_id
                  ? `Stripe: ${dossier.billing.stripe_customer_id}`
                  : undefined
              }
            />
            <MetricCard
              label={say("Top-ups / Spent", "Recharges / Dépensé")}
              value={formatEuros(dossier.billing.total_top_ups_cents, locale)}
              hint={`-${formatEuros(dossier.billing.total_spent_executions_cents, locale)}`}
            />
            <MetricCard
              label={say("Admin adj. / Referral", "Ajust. admin / Parrainage")}
              value={formatEuros(dossier.billing.total_admin_adjustments_cents, locale, true)}
              hint={formatEuros(dossier.billing.total_referral_bonus_cents, locale, true)}
            />
            <MetricCard
              label={text.sessionsTitle}
              value={text.activeSessions(formatCount(dossier.sessions.active_count, locale))}
              hint={
                dossier.sessions.latest_expires_at
                  ? formatDateTime(dossier.sessions.latest_expires_at, locale)
                  : undefined
              }
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader title={text.noteTitle} />
              <PanelBody>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAction(
                      "note",
                      () => adminApi.updateUserNote(userId, noteDraft),
                      text.noteSaved,
                    );
                  }}
                  className="grid gap-3"
                >
                  <Textarea
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder={text.notePlaceholder}
                    maxLength={2000}
                  />
                  <div>
                    <Button type="submit" size="sm" disabled={busy !== null}>
                      {busy === "note" ? <Loader2 className="animate-spin" /> : <Save />}
                      {text.saveNote}
                    </Button>
                  </div>
                </form>
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader title={text.attributionTitle} />
              <PanelBody className="space-y-3">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <dt className="text-ink-muted">{say("Source / Medium", "Source / Support")}</dt>
                    <dd className="font-mono">
                      {dossier.attribution.signup_source ?? "direct"} /{" "}
                      {dossier.attribution.signup_medium ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">{say("Campaign", "Campagne")}</dt>
                    <dd className="font-mono">
                      {dossier.attribution.campaign_code ??
                        dossier.attribution.signup_campaign ??
                        "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">{say("Landing path", "Page d'arrivée")}</dt>
                    <dd className="truncate font-mono">
                      {dossier.attribution.landing_path ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">{say("Referral code", "Code de parrainage")}</dt>
                    <dd className="font-mono font-semibold text-spark-ink">
                      {dossier.attribution.referral_code}
                    </dd>
                  </div>
                </dl>
                {dossier.attribution.referred_by_id && dossier.attribution.referred_by_username && (
                  <p className="text-xs text-ink-muted">
                    <button
                      type="button"
                      onClick={() => onOpenUser(dossier.attribution.referred_by_id!)}
                      className="cursor-pointer font-medium text-spark-ink hover:underline"
                    >
                      {text.referredBy(dossier.attribution.referred_by_username)}
                    </button>
                  </p>
                )}

                <div className="border-t border-line pt-3">
                  <h3 className="mb-2 text-xs font-semibold text-ink-muted">{text.tokensTitle}</h3>
                  {dossier.admin_tokens.length === 0 ? (
                    <p className="text-xs text-ink-muted">{text.noTokens}</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {dossier.admin_tokens.map((tok) => (
                        <li key={tok.id} className="flex items-center justify-between gap-2">
                          <span className="font-mono">{tok.label}</span>
                          <Tag tone={tok.revoked_at ? "danger" : "accent"}>
                            {tok.revoked_at ? text.tokenRevoked : text.tokenActive}
                          </Tag>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </PanelBody>
            </Panel>
          </div>

          <Panel>
            <PanelHeader title={text.botsTitle} />
            <PanelBody>
              {dossier.bots.length === 0 ? (
                <p className="text-xs text-ink-muted">{text.noBots}</p>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label={text.botsTitle}
                  className="overflow-x-auto"
                >
                  <table className="w-full text-left text-xs">
                    <thead className="text-ink-muted">
                      <tr>
                        <th scope="col" className="py-1.5 font-medium">
                          {say("Bot", "Bot")}
                        </th>
                        <th scope="col" className="py-1.5 font-medium">
                          {say("Plan / Status", "Offre / État")}
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          {say("30d / Month", "30 j / Mois")}
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          {say("Guilds", "Serveurs")}
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          {say("Action", "Action")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {dossier.bots.map((bot) => (
                        <tr key={bot.id} className="border-t border-line align-middle">
                          <th scope="row" className="py-2 font-medium">
                            <span>{bot.name}</span>
                            <span className="block font-mono text-[11px] font-normal text-ink-faint">
                              {bot.application_id}
                              {bot.source_template && ` · tpl:${bot.source_template}`}
                            </span>
                          </th>
                          <td className="py-2">
                            <Tag tone={bot.plan === "free" ? "outline" : "accent"}>
                              {copy.plans[bot.plan]}
                            </Tag>
                            {bot.suspension ? (
                              <Tag tone="danger" className="ml-1.5">
                                {serverWord(bot.suspension.reason, locale)}
                              </Tag>
                            ) : (
                              <Tag
                                tone={bot.status === "online" ? "accent" : "neutral"}
                                className="ml-1.5"
                              >
                                {serverWord(bot.status, locale)}
                              </Tag>
                            )}
                            {bot.plan_override && (
                              <span className="mt-1 block text-[11px] text-ink-muted">
                                {text.planSetByAdmin}
                                {bot.paid_plan !== "free" &&
                                  ` · ${text.planPaid(copy.plans[bot.paid_plan])}`}
                              </span>
                            )}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums">
                            {formatCount(bot.runs_last_30d, locale)} /{" "}
                            {formatCount(bot.executions_this_month, locale)}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums">
                            {bot.approximate_guild_count ?? "—"}
                          </td>
                          <td className="py-2">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy !== null}
                                onClick={() => setPlanBot(bot)}
                              >
                                <BadgeCheck />
                                {text.changePlan}
                              </Button>
                              {bot.suspension ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busy !== null}
                                  onClick={() =>
                                    void runAction(`bot-${bot.id}`, () =>
                                      adminApi.resumeBot(bot.id),
                                    )
                                  }
                                >
                                  <Play />
                                  {copy.admin.resume}
                                </Button>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busy !== null}
                                  onClick={() =>
                                    void runAction(`bot-${bot.id}`, () =>
                                      adminApi.suspendBot(
                                        bot.id,
                                        say(
                                          "Suspended from user dossier",
                                          "Suspendu depuis le dossier du compte",
                                        ),
                                      ),
                                    )
                                  }
                                >
                                  <OctagonPause />
                                  {copy.admin.suspend}
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </PanelBody>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader title={text.ledgerTitle} />
              <PanelBody>
                {dossier.billing.ledger.length === 0 ? (
                  <p className="text-xs text-ink-muted">{text.noLedger}</p>
                ) : (
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label={text.ledgerTitle}
                    className="overflow-x-auto"
                  >
                    <table className="w-full text-left text-xs">
                      <thead className="text-ink-muted">
                        <tr>
                          <th scope="col" className="py-1.5 font-medium">
                            {say("Date", "Date")}
                          </th>
                          <th scope="col" className="py-1.5 font-medium">
                            {say("Reason / Note", "Raison / Note")}
                          </th>
                          <th scope="col" className="py-1.5 text-right font-medium">
                            {say("Delta", "Variation")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {dossier.billing.ledger.map((row) => (
                          <tr key={row.id} className="border-t border-line">
                            <td className="py-1.5 whitespace-nowrap text-ink-muted">
                              {formatDateTime(row.created_at, locale)}
                            </td>
                            <td className="py-1.5">
                              <Tag tone="outline">{serverWord(row.reason, locale)}</Tag>
                              {row.note && (
                                <span className="ml-1.5 text-ink-muted">
                                  {serverSentence(row.note, locale)}
                                </span>
                              )}
                            </td>
                            <td
                              className={`py-1.5 text-right font-mono tabular-nums ${row.delta_cents < 0 ? "text-danger" : "text-spark-ink"}`}
                            >
                              {formatEuros(row.delta_cents, locale, true)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader title={text.executionsTitle} />
              <PanelBody>
                {dossier.recent_executions.length === 0 ? (
                  <p className="text-xs text-ink-muted">{text.noExecutions}</p>
                ) : (
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label={text.executionsTitle}
                    className="overflow-x-auto"
                  >
                    <table className="w-full text-left text-xs">
                      <thead className="text-ink-muted">
                        <tr>
                          <th scope="col" className="py-1.5 font-medium">
                            {say("Bot / Trigger", "Bot / Déclencheur")}
                          </th>
                          <th scope="col" className="py-1.5 font-medium">
                            {say("Result", "Résultat")}
                          </th>
                          <th scope="col" className="py-1.5 text-right font-medium">
                            {say("Duration", "Durée")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {dossier.recent_executions.map((ex, idx) => (
                          <tr key={`${ex.created_at}-${idx}`} className="border-t border-line">
                            <td className="py-1.5">
                              <span className="font-medium">{ex.bot_name}</span>
                              <span className="ml-1.5 font-mono text-ink-muted">
                                {loggedTrigger(ex.trigger, locale)}
                              </span>
                            </td>
                            <td className="py-1.5">
                              <Tag tone={ex.success ? "accent" : "danger"}>
                                {ex.success ? "ok" : say("error", "erreur")}
                              </Tag>
                              {ex.error && (
                                <span className="ml-1.5 text-[11px] text-danger">
                                  {savedText(ex.error, ex.error_fr, locale)}
                                </span>
                              )}
                            </td>
                            <td className="py-1.5 text-right font-mono tabular-nums">
                              {ex.duration_ms} ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PanelBody>
            </Panel>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader title={text.referralsTitle} />
              <PanelBody>
                {dossier.referrals_made.length === 0 ? (
                  <p className="text-xs text-ink-muted">{text.noReferrals}</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {dossier.referrals_made.map((r) => (
                      <li
                        key={r.referred_id}
                        className="flex items-center justify-between gap-2 border-t border-line pt-2 first:border-t-0 first:pt-0"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenUser(r.referred_id)}
                          className="cursor-pointer font-medium text-spark-ink hover:underline"
                        >
                          {r.referred_username}
                        </button>
                        <div className="flex items-center gap-2">
                          <Tag tone={r.status === "rewarded" ? "accent" : "neutral"}>
                            {serverWord(r.status, locale)}
                          </Tag>
                          <span className="font-mono">{formatEuros(r.reward_cents, locale)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader title={text.auditTitle} />
              <PanelBody>
                {dossier.audit_history.length === 0 ? (
                  <p className="text-xs text-ink-muted">{text.noAudit}</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {dossier.audit_history.map((a) => (
                      <li
                        key={a.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 first:border-t-0 first:pt-0"
                      >
                        <span>
                          <Tag tone="outline">{auditAction(a.action, locale)}</Tag>
                          <span className="ml-2 text-ink-muted">{a.admin_username ?? "—"}</span>
                        </span>
                        <span className="text-ink-faint">
                          {formatDateTime(a.created_at, locale)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </PanelBody>
            </Panel>
          </div>
        </>
      )}

      <Dialog
        open={banOpen}
        onClose={() => !busy && setBanOpen(false)}
        title={text.banReasonTitle}
        description={text.banReasonHint}
        closeLabel={copy.common.close}
      >
        <form onSubmit={(e) => void submitBan(e)} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="ban-reason-input" className="text-xs font-medium">
              {text.banReasonLabel}
            </label>
            <Input
              id="ban-reason-input"
              required
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              maxLength={500}
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setBanOpen(false)}>
              {copy.common.cancel}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={busy !== null || !banReason.trim()}
            >
              <Ban />
              {text.banUser}
            </Button>
          </div>
        </form>
      </Dialog>

      {planBot && (
        <BotPlanDialog
          key={planBot.id}
          bot={planBot}
          onClose={() => setPlanBot(null)}
          onChanged={() => {
            setPlanBot(null);
            void runAction("plan", async () => undefined, text.planChanged(planBot.name));
          }}
        />
      )}

      <Dialog
        open={creditOpen}
        onClose={() => !busy && setCreditOpen(false)}
        title={text.creditModalTitle}
        description={text.creditDeltaHint}
        closeLabel={copy.common.close}
      >
        <form onSubmit={(e) => void submitCredits(e)} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="credit-delta-input" className="text-xs font-medium">
              {text.creditDeltaLabel}
            </label>
            <Input
              id="credit-delta-input"
              type="number"
              required
              min={-100_000}
              max={100_000}
              value={creditDeltaCents}
              onChange={(e) => setCreditDeltaCents(Number(e.target.value) || 0)}
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="credit-note-input" className="text-xs font-medium">
              {text.creditNoteLabel}
            </label>
            <Input
              id="credit-note-input"
              required
              value={creditNote}
              onChange={(e) => setCreditNote(e.target.value)}
              maxLength={240}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreditOpen(false)}>
              {copy.common.cancel}
            </Button>
            <Button
              type="submit"
              disabled={busy !== null || creditDeltaCents === 0 || !creditNote.trim()}
            >
              <Coins />
              {copy.common.confirm}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
