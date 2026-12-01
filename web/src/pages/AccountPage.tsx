import { useState } from "react";
import { Download, Loader2, ShieldAlert, Trash2 } from "lucide-react";
import { ApiError, api } from "../api.ts";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Dialog,
  Input,
  PageHeader,
} from "../components/ui.tsx";
import { useI18n } from "../lib/useI18n.ts";

export function AccountPage() {
  const { copy } = useI18n();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);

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
      setError(failure instanceof Error ? failure.message : "Could not export data");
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
      const message = failure instanceof Error ? failure.message : "Could not delete account";
      setError(
        failure instanceof ApiError && failure.status === 503
          ? "Billing must be available to safely close an account with a Stripe subscription."
          : message,
      );
      setDeleting(false);
    }
  };

  return (
    <div className="grid max-w-2xl gap-6">
      <PageHeader title={copy.accountPage.title} description={copy.accountPage.description} />
      {error && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <Card>
        <CardHeader
          title={copy.accountPage.exportTitle}
          description={copy.accountPage.exportDescription}
          action={
            <Button variant="outline" onClick={() => void exportData()} disabled={exporting}>
              {exporting ? <Loader2 className="animate-spin" /> : <Download />}
              {copy.accountPage.downloadExport}
            </Button>
          }
        />
      </Card>

      <Card className="border-destructive/30">
        <CardHeader
          title={copy.accountPage.deleteTitle}
          description={copy.accountPage.deleteDescription}
          action={
            <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
              <Trash2 />
              {copy.accountPage.deleteAccount}
            </Button>
          }
        />
        <CardContent>
          <p className="flex gap-2 text-sm text-muted-foreground">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
            {copy.accountPage.gdprWarning}
          </p>
        </CardContent>
      </Card>

      <Dialog
        open={confirmOpen}
        onClose={() => !deleting && setConfirmOpen(false)}
        title={copy.accountPage.confirmTitle}
        description={copy.accountPage.confirmDescription}
      >
        <label className="grid gap-2 text-sm font-medium">
          <span>
            {copy.accountPage.typeToConfirmPrefix} <code>DELETE</code>{" "}
            {copy.accountPage.typeToConfirmSuffix}
          </span>
          <Input
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            autoFocus
          />
        </label>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={deleting}>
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
