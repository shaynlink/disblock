/**
 * The images of the Cloud. Programs and workspaces hold them as `media:<id>`, as the bot reads
 * them (`crates/program/src/media.rs`); browsers load them through the API.
 */

/** An image of the account's Cloud. */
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

/** A bot that shows an image. */
export interface MediaUse {
  bot_id: string;
  bot_name: string;
  /** In a program that runs, and not only in the editor. */
  live: boolean;
}

const MEDIA_ADDRESS = /^media:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

export function mediaAddress(id: string): string {
  return `media:${id}`;
}

/** The id in `media:<id>`. */
export function mediaId(address: string): string | null {
  return MEDIA_ADDRESS.exec(address.trim())?.[1] ?? null;
}

export function mediaFileUrl(id: string): string {
  return `/api/media/${id}/file`;
}

/** Where a browser finds an image: on the web, or in the Cloud. */
export function imageSource(address: string | undefined): string | undefined {
  const id = address && mediaId(address);
  if (id) {
    return mediaFileUrl(id);
  }
  try {
    const url = new URL(address ?? "");
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
