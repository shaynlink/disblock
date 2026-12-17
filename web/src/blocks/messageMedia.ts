import { mediaId } from "../lib/media.ts";
import type { ComponentRow, Embed } from "../types.ts";

/** The parts of a message that show images. */
export interface MessageImages {
  embeds?: readonly Embed[];
  components?: readonly ComponentRow[];
}

function embedAddresses(embed: Embed): (string | undefined)[] {
  return [embed.image_url, embed.thumbnail_url, embed.author?.icon_url, embed.footer?.icon_url];
}

function layoutAddresses(component: ComponentRow): string[] {
  switch (component.type) {
    case "section":
      return component.accessory.type === "image" ? [component.accessory.image.url] : [];
    case "gallery":
      return component.images.map(({ url }) => url);
    case "container":
      return component.components.flatMap(layoutAddresses);
    default:
      return [];
  }
}

/** The images of the Cloud that a message shows: the bot sends each as a file of the message. */
export function messageMediaIds({ embeds = [], components = [] }: MessageImages): Set<string> {
  const addresses = [...embeds.flatMap(embedAddresses), ...components.flatMap(layoutAddresses)];
  return new Set(addresses.flatMap((address) => (address && mediaId(address)) || []));
}
