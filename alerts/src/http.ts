const TIMEOUT_MS = 10_000;

/** Fetches JSON. Errors name the host and status only: URLs and bodies could hold secrets. */
export async function getJson(url: string | URL, authorization: string): Promise<unknown> {
  const target = new URL(url);
  const response = await fetch(target, {
    headers: { authorization, accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`${target.host} a répondu ${response.status}`);
  }
  return response.json();
}

export function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

export function list(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

export function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}
