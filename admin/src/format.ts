import type { AdminLocale, ProviderStatus } from "./types.ts";

export function providerStatusTone(
  status: ProviderStatus,
): "accent" | "warning" | "danger" | "outline" {
  switch (status) {
    case "healthy":
      return "accent";
    case "degraded":
      return "warning";
    case "down":
      return "danger";
    default:
      return "outline";
  }
}

export function formatCount(value: number, locale: AdminLocale): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function formatEuros(cents: number, locale: AdminLocale, signed = false): string {
  const value = cents / 100;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
    signDisplay: signed ? "always" : "auto",
  }).format(value);
}

export function formatBytes(bytes: number | null | undefined, locale: AdminLocale): string {
  if (bytes == null || !Number.isFinite(bytes)) {
    return "—";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = Math.max(0, bytes);
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const num = new Intl.NumberFormat(locale, {
    maximumFractionDigits: idx === 0 ? 0 : 1,
  }).format(value);
  return `${num} ${units[idx]}`;
}

export function formatDateTime(iso: string | null | undefined, locale: AdminLocale): string {
  if (!iso) {
    return "—";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export function formatShortDate(iso: string | null | undefined, locale: AdminLocale): string {
  if (!iso) {
    return "—";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatDurationMs(ms: number | null | undefined, locale: AdminLocale): string {
  if (ms == null || !Number.isFinite(ms)) {
    return "—";
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(ms)} ms`;
}

export function discordAvatarUrl(discordId: string, avatar: string | null): string {
  if (!avatar) {
    return "https://cdn.discordapp.com/embed/avatars/0.png";
  }
  return `https://cdn.discordapp.com/avatars/${discordId}/${avatar}.png?size=128`;
}
