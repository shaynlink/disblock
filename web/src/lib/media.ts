/**
 * The images of the Cloud. Programs and workspaces hold them as `media:<id>`, as the bot reads
 * them (`crates/program/src/media.rs`); browsers load them through the API.
 */

/** An image of a bot's Cloud. */
export interface Media {
  id: string;
  name: string;
  content_type: string;
  bytes: number;
  width: number;
  height: number;
  created_at: string;
}

export interface CloudQuota {
  bytes: number;
  files: number;
}

export interface CloudUsage extends CloudQuota {
  quota: CloudQuota;
}

export interface MediaPage {
  items: Media[];
  /** Asks for the page that follows. */
  next: string | null;
  usage: CloudUsage;
}

/** Where the bot shows an image. */
export interface MediaUses {
  /** In a program that runs. */
  live: boolean;
  /** In the blocks of the editor. */
  drafted: boolean;
}

const MEDIA_ADDRESS = /^media:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

export function mediaAddress(id: string): string {
  return `media:${id}`;
}

/** The id in `media:<id>`. */
export function mediaId(address: string): string | null {
  return MEDIA_ADDRESS.exec(address.trim())?.[1] ?? null;
}

export function mediaFileUrl(botId: string, id: string): string {
  return `/api/bots/${botId}/media/${id}/file`;
}

/** Where a browser finds an image: on the web, or in the Cloud of `botId`. */
export function imageSource(address: string | undefined, botId: string | null): string | undefined {
  const id = address && mediaId(address);
  if (id) {
    return botId === null ? undefined : mediaFileUrl(botId, id);
  }
  try {
    const url = new URL(address ?? "");
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
