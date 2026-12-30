import type { ComponentRow, LayoutComponent } from "../types.ts";

/**
 * Messages made of layout components, as `crates/program/src/compile/messages.rs` checks them:
 * one text, section, gallery, separator or container makes the whole message a layout, which
 * Discord shows in order and refuses embeds and polls in.
 */

export function isLayoutComponent(component: ComponentRow): component is LayoutComponent {
  return (
    component.type !== "buttons" &&
    component.type !== "select_menu" &&
    component.type !== "entity_select_menu"
  );
}

export function isLayout(components: readonly ComponentRow[] | undefined): boolean {
  return components?.some(isLayoutComponent) ?? false;
}

/** What a layout holds: the components Discord counts, and the characters of its texts. */
export interface LayoutSize {
  components: number;
  characters: number;
}

function componentSize(component: ComponentRow): LayoutSize {
  switch (component.type) {
    case "text":
      return { components: 1, characters: Array.from(component.content).length };
    case "section":
      // The section, its text and its image or button.
      return { components: 3, characters: Array.from(component.content).length };
    case "gallery":
    case "separator":
      return { components: 1, characters: 0 };
    case "buttons":
      return { components: 1 + component.buttons.length, characters: 0 };
    case "select_menu":
    case "entity_select_menu":
      return { components: 2, characters: 0 };
    case "container":
      return component.components.map(componentSize).reduce(addSizes, {
        components: 1,
        characters: 0,
      });
  }
}

function addSizes(a: LayoutSize, b: LayoutSize): LayoutSize {
  return { components: a.components + b.components, characters: a.characters + b.characters };
}

/** The size of a whole layout: its content and each of its files are components too. */
export function layoutSize(message: {
  content: string;
  components: readonly ComponentRow[];
  files: number;
}): LayoutSize {
  const hasContent = message.content.trim() !== "";
  return message.components.map(componentSize).reduce(addSizes, {
    components: message.files + (hasContent ? 1 : 0),
    characters: hasContent ? Array.from(message.content).length : 0,
  });
}
