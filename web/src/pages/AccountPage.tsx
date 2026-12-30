import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Gift,
  KeyRound,
  Loader2,
  Tag as TagIcon,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { Link } from "react-router";
import { type AccountReferral, ApiError, api } from "../api.ts";
import { TopBar } from "../components/AppChrome.tsx";
import {
  Button,
  Dialog,
  Input,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
} from "../components/ui.tsx";
import { Tag } from "../components/Tag.tsx";
import { trackEvent } from "../lib/analytics.ts";
import { formatEuros } from "../lib/plan.ts";
import { appButtonClass } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { useSay } from "../lib/useSay.ts";

export function AccountPage() {
  const { locale, copy } = useI18n();
  const say = useSay();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [referral, setReferral] = useState<AccountReferral | null>(null);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoStatus, setPromoStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    api
      .referral()
      .then((data) => {
        if (active) {
          setReferral(data);
        }
      })
      .catch(() => {
        // Keep account page functional if referral fetch temporarily fails.
      });
    return () => {
      active = false;
    };
  }, []);

  const copyReferralLink = async () => {
    if (!referral) {
      return;
    }
    try {
      await navigator.clipboard.writeText(referral.referral_url);
      setCopiedReferral(true);
      trackEvent("referral_link_copied", { referral_code: referral.referral_code });
      window.setTimeout(() => setCopiedReferral(false), 2000);
    } catch {
      // Ignore clipboard permission errors.
    }
  };

  const applyPromo = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = promoCode.trim();
    if (!cleaned || promoBusy) {
      return;
    }
    setPromoBusy(true);
    setPromoStatus(null);
    try {
      const result = await api.redeemPromo(cleaned);
      trackEvent("promo_redeemed", {
        code: result.code,
        campaign_name: result.campaign_name,
        credits_granted_cents: result.credits_granted_cents,
      });
      setPromoStatus({
        ok: true,
        text: copy.accountPage.promoSuccess(
          formatEuros(result.credits_granted_cents, locale),
          result.campaign_name,
        ),
      });
      setPromoCode("");
    } catch (failure) {
      setPromoStatus({
        ok: false,
        text:
          failure instanceof Error
            ? failure.message
            : say("Could not redeem promo code", "Impossible d'utiliser le code promo"),
      });
    } finally {
      setPromoBusy(false);
    }
  };

  const exportData = async () => {
    setExporting(true);
    setError(null);
    try {
      const data = await api.accountExport();
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      link.download = "disblock-account-export.json";
      link.click();
      URL.revokeObjectURL(url);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not export data", "Impossible d'exporter les données"),
      );
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setError(null);
    try {
      await api.deleteAccount();
      window.location.assign("/");
    } catch (failure) {
      const message =
        failure instanceof Error
          ? failure.message
          : say("Could not delete account", "Impossible de supprimer le compte");
      setError(
        failure instanceof ApiError && failure.status === 503
          ? say(
              "Billing must be available to safely close an account with a Stripe subscription.",
              "La facturation doit être disponible pour fermer sans risque un compte qui a un abonnement Stripe.",
            )
          : message,
      );
      setDeleting(false);
    }
  };

  return (
    <div className="grid max-w-[720px] gap-6">
      <TopBar crumbs={[{ label: copy.nav.account }]} />
      <PageHeader title={copy.accountPage.title} description={copy.accountPage.description} />
      {error && <Notice tone="danger">{error}</Notice>}

      <Panel>
        <PanelHeader
          title={copy.accountBilling.title}
          description={copy.accountBilling.description}
          action={
            <Link to="/account/billing" className={appButtonClass("outline")}>
              <Wallet />
              {copy.accountBilling.open}
            </Link>
          }
        />
      </Panel>

      <Panel>
        <PanelHeader
          title={copy.apiAccess.title}
          description={copy.apiAccess.panelDescription}
          action={
            <Link to="/account/api" className={appButtonClass("outline")}>
              <KeyRound />
              {copy.apiAccess.open}
            </Link>
          }
        />
      </Panel>

      <Panel>
        <PanelHeader
          title={
            <span className="flex items-center gap-2">
              <Gift className="size-4 text-spark-ink" aria-hidden="true" />
              {copy.accountPage.referralTitle}
            </span>
          }
          description={copy.accountPage.referralDescription}
        />
        <PanelBody className="space-y-4">
          {referral && (
            <>
              <p className="text-xs text-ink-muted">
                {copy.accountPage.referralBonusHint(
                  formatEuros(referral.reward_cents, locale),
                  String(referral.annual_cap),
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label={copy.accountPage.referralLinkLabel}
                  readOnly
                  value={referral.referral_url}
                  className="min-w-[220px] flex-1 font-mono text-xs"
                />
                <Button variant="outline" size="sm" onClick={() => void copyReferralLink()}>
                  {copiedReferral ? <Check /> : <Copy />}
                  {copiedReferral ? copy.accountPage.copiedReferral : copy.accountPage.copyReferral}
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="size-3.5" aria-hidden="true" />
                  {copy.accountPage.referralProgress(
                    String(referral.rewarded_this_year),
                    String(referral.annual_cap),
                    formatEuros(referral.total_earned_cents, locale),
                  )}
                </span>
                {referral.referred_by_username && (
                  <Tag tone="accent">
                    {copy.accountPage.referralInvitedBy(referral.referred_by_username)}
                  </Tag>
                )}
              </div>
              {referral.referrals.length === 0 ? (
                <p className="text-xs text-ink-muted">{copy.accountPage.referralEmpty}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-ink-muted">
                      <tr>
                        <th scope="col" className="py-1.5 font-medium">
                          {copy.accountPage.referralUserCol}
                        </th>
                        <th scope="col" className="py-1.5 font-medium">
                          {copy.accountPage.referralStatusCol}
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          {copy.accountPage.referralRewardCol}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {referral.referrals.map((item, idx) => (
                        <tr key={`${item.username}-${idx}`} className="border-t border-line">
                          <td className="py-1.5 font-mono">{item.username}</td>
                          <td className="py-1.5">
                            <Tag tone={item.status === "rewarded" ? "accent" : "neutral"}>
                              {copy.accountPage.referralStatusLabels[item.status] ?? item.status}
                            </Tag>
                          </td>
                          <td className="py-1.5 text-right tabular-nums">
                            {formatEuros(item.reward_cents, locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={
            <span className="flex items-center gap-2">
              <TagIcon className="size-4 text-ink-muted" aria-hidden="true" />
              {copy.accountPage.promoTitle}
            </span>
          }
          description={copy.accountPage.promoDescription}
        />
        <PanelBody className="space-y-3">
          <form onSubmit={(e) => void applyPromo(e)} className="flex flex-wrap items-center gap-2">
            <Input
              aria-label={copy.accountPage.promoTitle}
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              placeholder={copy.accountPage.promoPlaceholder}
              className="max-w-xs font-mono uppercase"
            />
            <Button type="submit" variant="outline" disabled={promoBusy || !promoCode.trim()}>
              {promoBusy && <Loader2 className="animate-spin" />}
              {copy.accountPage.promoApply}
            </Button>
          </form>
          {promoStatus && (
            <Notice tone={promoStatus.ok ? "positive" : "danger"}>{promoStatus.text}</Notice>
          )}
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={copy.accountPage.exportTitle}
          description={copy.accountPage.exportDescription}
          action={
            <Button variant="outline" onClick={() => void exportData()} disabled={exporting}>
              {exporting ? <Loader2 className="animate-spin" /> : <Download />}
              {copy.accountPage.downloadExport}
            </Button>
          }
        />
      </Panel>

      <Panel className="border-danger/40">
        <PanelHeader
          title={copy.accountPage.deleteTitle}
          description={copy.accountPage.deleteDescription}
          action={
            <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
              <Trash2 />
              {copy.accountPage.deleteAccount}
            </Button>
          }
        />
        <PanelBody>
          <Notice tone="warning">{copy.accountPage.gdprWarning}</Notice>
        </PanelBody>
      </Panel>

      <Dialog
        open={confirmOpen}
        onClose={() => !deleting && setConfirmOpen(false)}
        title={copy.accountPage.confirmTitle}
        description={copy.accountPage.confirmDescription}
      >
        <label className="grid gap-2 text-sm font-medium">
          <span>
            {copy.accountPage.typeToConfirmPrefix}{" "}
            <code className="font-mono text-[13px]">DELETE</code>{" "}
            {copy.accountPage.typeToConfirmSuffix}
          </span>
          <Input
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            autoFocus
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={deleting}>
            {copy.accountPage.cancel}
          </Button>
          <Button
            variant="destructive"
            onClick={() => void deleteAccount()}
            disabled={confirmation !== "DELETE" || deleting}
          >
            {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
            {copy.accountPage.deletePermanently}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
