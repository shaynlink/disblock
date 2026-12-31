import { tryAdminMockRequest } from "./devMock.ts";
import { formatCount } from "./format.ts";
import { readStoredLocale } from "./i18n.ts";
import type {
  AdminOverview,
  AdminSettings,
  AuditPage,
  CapacityUpdateRequest,
  CreateCampaignRequest,
  MarketingOverview,
  MonitoringOverview,
  Plan,
  UpdateCampaignRequest,
  UserDossier,
  AdminUsersPage,
  UsersFilterParams,
} from "./types.ts";

export { formatCount };

export class AdminApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
  }
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value) !== "") {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const mocked = await tryAdminMockRequest<T>(method, path, body);
  if (mocked.handled) {
    return mocked.data;
  }

  const response = await fetch(`/admin${path}`, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const contentType = response.headers.get("content-type") ?? "";
    let message = response.statusText || `HTTP ${response.status}`;
    if (contentType.includes("application/json")) {
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        error_fr?: string;
      } | null;
      // The server sends both languages: `error` is English, `error_fr` French.
      message = (readStoredLocale() === "fr" && payload?.error_fr) || payload?.error || message;
    }
    throw new AdminApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

async function downloadFile(path: string, fallbackFilename: string): Promise<void> {
  const mocked = await tryAdminMockRequest<string>("GET", path);
  if (mocked.handled) {
    const type = fallbackFilename.endsWith(".json")
      ? "application/json;charset=utf-8"
      : "text/csv;charset=utf-8";
    const blob = new Blob([mocked.data], { type });
    triggerBlobDownload(blob, fallbackFilename);
    return;
  }

  const response = await fetch(`/admin${path}`);
  if (!response.ok) {
    throw new AdminApiError(response.status, response.statusText || `HTTP ${response.status}`);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename=([^;]+)/i.exec(disposition);
  const filename = match ? match[1].replace(/^"|"$/g, "").trim() : fallbackFilename;
  triggerBlobDownload(blob, filename);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const adminApi = {
  overview: () => request<AdminOverview>("GET", "/overview"),
  updateSettings: (settings: AdminSettings) => request<AdminSettings>("PUT", "/settings", settings),
  admitWaiting: (count: number) =>
    request<{ admitted: number }>("POST", "/waitlist/admit", { count }),
  suspendBot: (id: string, note: string) => request<void>("POST", `/bots/${id}/suspend`, { note }),
  resumeBot: (id: string) => request<void>("POST", `/bots/${id}/resume`),
  setBotPlan: (id: string, plan: Plan, note: string) =>
    request<void>("PUT", `/bots/${id}/plan`, { plan, note }),
  followBotSubscription: (id: string) => request<void>("DELETE", `/bots/${id}/plan`),

  audit: (params?: { action?: string; q?: string; limit?: number; offset?: number }) =>
    request<AuditPage>(
      "GET",
      `/audit${buildQuery({
        action: params?.action,
        q: params?.q,
        limit: params?.limit,
        offset: params?.offset,
      })}`,
    ),

  monitoring: (refresh = false) =>
    request<MonitoringOverview>("GET", `/monitoring${buildQuery({ refresh })}`),

  marketing: (days = 30) => request<MarketingOverview>("GET", `/marketing${buildQuery({ days })}`),
  createCampaign: (body: CreateCampaignRequest) =>
    request<{ id: string }>("POST", "/marketing/campaigns", body),
  updateCampaign: (id: string, body: UpdateCampaignRequest) =>
    request<void>("PATCH", `/marketing/campaigns/${id}`, body),
  updateCapacity: (body: CapacityUpdateRequest) =>
    request<void>("PUT", "/marketing/capacity", body),
  reviewReferral: (id: string, action: "approve" | "reject", reason?: string) =>
    request<void>("POST", `/marketing/referrals/${id}/review`, { action, reason }),

  users: (params: UsersFilterParams) =>
    request<AdminUsersPage>(
      "GET",
      `/users${buildQuery({
        q: params.q,
        status: params.status,
        plan: params.plan,
        sort: params.sort,
        dir: params.dir,
        limit: params.limit,
        offset: params.offset,
      })}`,
    ),
  downloadUsersCsv: (params: UsersFilterParams) =>
    downloadFile(
      `/users/export.csv${buildQuery({
        q: params.q,
        status: params.status,
        plan: params.plan,
        sort: params.sort,
        dir: params.dir,
      })}`,
      "disblock-users.csv",
    ),
  userDossier: (id: string) => request<UserDossier>("GET", `/users/${id}`),
  downloadUserDossier: (id: string, format: "csv" | "json") =>
    downloadFile(`/users/${id}/export${buildQuery({ format })}`, `disblock-user-${id}.${format}`),
  admitUser: (id: string) => request<void>("POST", `/users/${id}/admit`),
  updateUserNote: (id: string, note: string) => request<void>("PUT", `/users/${id}/note`, { note }),
  banUser: (id: string, reason: string) => request<void>("POST", `/users/${id}/ban`, { reason }),
  unbanUser: (id: string) => request<void>("POST", `/users/${id}/unban`),
  adjustUserCredits: (id: string, delta_cents: number, note: string) =>
    request<{ balance_cents: number }>("POST", `/users/${id}/credits`, { delta_cents, note }),
};
