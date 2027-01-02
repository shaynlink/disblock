/** Pure simulator inputs. Reading or publishing a feed never makes a network request here. */
import { SimulationError } from "./simulationError.ts";
import { say } from "./wording.ts";

export const SAMPLE_FEED =
  '<rss version="2.0"><channel><title>Disblock</title><item><title>Disblock v0.1.0</title><link>https://disblock.org/blog/release-0-1-0/</link></item></channel></rss>';

export class FeedError extends SimulationError {}

function root(xml: string) {
  if (new TextEncoder().encode(xml).length > 524288 || /<!DOCTYPE/i.test(xml))
    throw new FeedError(
      say("XML exceeds 512 KiB or contains a DTD.", "Le XML dépasse 512 Kio ou contient une DTD."),
    );
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new FeedError(say("Invalid XML.", "XML non valide."));
  let count = 0;
  function check(node: Node, depth: number) {
    if (depth > 32 || ++count > 12000)
      throw new FeedError(
        say("XML is too large or deeply nested.", "Le XML est trop gros ou trop imbriqué."),
      );
    for (const child of node.childNodes) check(child, depth + 1);
  }
  check(doc.documentElement, 1);
  return doc.documentElement;
}

interface XmlNode {
  name: string;
  attributes: Record<string, string>;
  children: (XmlNode | string)[];
}

export function parseXml(xml: string): XmlNode {
  function tree(element: Element): XmlNode {
    const children: (XmlNode | string)[] = [];
    for (const node of element.childNodes) {
      if (node.nodeType === 1) children.push(tree(node as Element));
      if (node.nodeType === 3 || node.nodeType === 4) children.push(node.textContent ?? "");
    }
    return {
      name: element.tagName,
      attributes: Object.fromEntries(Array.from(element.attributes, (a) => [a.name, a.value])),
      children,
    };
  }
  return tree(root(xml));
}

export function stringifyXml(value: unknown) {
  function name(key: unknown) {
    if (typeof key !== "string" || !key || /[\s<>&=/"'!?]/u.test(key))
      throw new FeedError(say("Invalid XML name.", "Nom XML non valide."));
    return key;
  }
  function escape(v: unknown) {
    if (v != null && typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean")
      throw new FeedError(say("Expected XML text.", "Un texte XML est attendu."));
    return String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("\r", "&#13;")
      .replaceAll("\n", "&#10;")
      .replaceAll("\t", "&#9;");
  }
  function write(v: unknown, depth: number): string {
    if (depth > 32 || !v || typeof v !== "object")
      throw new FeedError(say("Expected an XML element.", "Un élément XML est attendu."));
    const { name: key, attributes = {}, children = [] } = v as Partial<XmlNode>;
    const tag = name(key);
    if (
      !attributes ||
      typeof attributes !== "object" ||
      Array.isArray(attributes) ||
      !Array.isArray(children)
    )
      throw new FeedError(
        say(
          "Expected XML attributes and children.",
          "Des attributs et des enfants XML sont attendus.",
        ),
      );
    const attrs = Object.entries(attributes)
      .map(([k, val]) => ` ${name(k)}="${escape(val)}"`)
      .join("");
    return `<${tag}${attrs}>${children.map((child) => (child && typeof child === "object" ? write(child, depth + 1) : escape(child))).join("")}</${tag}>`;
  }
  const xml = write(value, 1);
  root(xml);
  return xml;
}

function field(element: Element, ...names: string[]) {
  for (const name of names) {
    const text = Array.from(element.children)
      .find((c) => c.localName === name)
      ?.textContent?.trim();
    if (text) return text;
  }
  return "";
}

function link(element: Element, rel: string) {
  const node = Array.from(element.children).find(
    (c) => c.localName === "link" && (c.getAttribute("rel") ?? "alternate") === rel,
  );
  return (node?.getAttribute("href") ?? node?.textContent ?? "").trim();
}

export function parseFeed(xml: string) {
  const node = root(xml);
  const channel =
    node.localName === "rss"
      ? Array.from(node.children).find((c) => c.localName === "channel")
      : node.localName === "feed"
        ? node
        : null;
  if (!channel)
    throw new FeedError(say("Expected RSS 2.0 or Atom.", "Un flux RSS 2.0 ou Atom est attendu."));
  const items = Array.from(channel.children)
    .filter((c) => c.localName === (node.localName === "rss" ? "item" : "entry"))
    .slice(0, 100)
    .map((item) => {
      const title = field(item, "title"),
        url = link(item, "alternate"),
        published = field(item, "pubDate", "published", "updated", "date"),
        description = field(item, "description", "summary", "content", "encoded");
      const id = field(item, "guid", "id") || url || [title, published, description].join("\n");
      return {
        id,
        title,
        link: url,
        published,
        description,
        author: field(item, "author", "creator"),
      };
    });
  return {
    title: field(channel, "title"),
    hub: link(channel, "hub"),
    topic: link(channel, "self"),
    items,
  };
}
