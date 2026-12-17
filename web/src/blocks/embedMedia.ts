import { mediaId } from "../lib/media.ts";
import type { Embed } from "../types.ts";

/** The images of the Cloud that embeds show: the bot sends each as a file of the message. */
export function embedMediaIds(embeds: readonly Embed[] | undefined): Set<string> {
  const addresses = (embeds ?? []).flatMap((embed) => [
    embed.image_url,
    embed.thumbnail_url,
    embed.author?.icon_url,
    embed.footer?.icon_url,
  ]);
  return new Set(addresses.flatMap((address) => (address && mediaId(address)) || []));
}
