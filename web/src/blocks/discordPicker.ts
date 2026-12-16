import * as Blockly from "blockly";
import type { BotResources } from "../types.ts";
import { type DiscordResourceKind, openFieldSession } from "./fieldSessions.ts";

let currentResources: BotResources | null = null;

export function setDiscordPickerResources(resources: BotResources | null): void {
  currentResources = resources;
}

export function getDiscordPickerResources(): BotResources | null {
  return currentResources;
}

interface FieldDiscordResourceConfig extends Blockly.FieldTextInputFromJsonConfig {
  resource?: DiscordResourceKind;
}

/** One channel, role or member of a server. */
export interface DiscordChoice {
  id: string;
  name: string;
  /** What tells two same names apart: a channel's kind, a member's username. */
  detail: string | null;
  /** A role's colour. */
  colour: string | null;
}

const CHANNEL_SIGNS: Readonly<Record<string, string>> = {
  voice: "🔊 ",
  stage: "🔊 ",
  forum: "💬 ",
  announcement: "📢 ",
};

function roleColour(colour: number): string {
  return colour > 0 ? `#${colour.toString(16).padStart(6, "0")}` : "#99aab5";
}

/** What can be picked on each server of the bot. */
export function discordChoices(
  resources: BotResources | null,
  kind: DiscordResourceKind,
): { server: string; choices: DiscordChoice[] }[] {
  return (resources?.guilds ?? []).map((guild) => {
    switch (kind) {
      case "channel":
        return {
          server: guild.name,
          choices: guild.channels.map((channel) => ({
            id: channel.id,
            name: `${CHANNEL_SIGNS[channel.kind] ?? "#"}${channel.name}`,
            detail: null,
            colour: null,
          })),
        };
      case "role":
        return {
          server: guild.name,
          choices: guild.roles.map((role) => ({
            id: role.id,
            name: `@${role.name}`,
            detail: null,
            colour: roleColour(role.color),
          })),
        };
      case "member":
        return {
          server: guild.name,
          choices: guild.members.map((member) => ({
            id: member.id,
            name: `@${member.name}`,
            detail: member.username,
            colour: null,
          })),
        };
    }
  });
}

/**
 * A Discord ID, shown by name when it is on one of the bot's servers. Clicking it lists what is
 * there, and typing an ID or a variable always works.
 */
export class FieldDiscordResource extends Blockly.FieldTextInput {
  readonly resourceKind: DiscordResourceKind;

  constructor(
    value?: string,
    validator?: Blockly.FieldTextInputValidator,
    config?: FieldDiscordResourceConfig,
  ) {
    super(value, validator, config);
    this.resourceKind = config?.resource ?? "channel";
  }

  static override fromJson(options: FieldDiscordResourceConfig): FieldDiscordResource {
    return new FieldDiscordResource(options.text, undefined, options);
  }

  protected override getText_(): string {
    // While it is typed, the field shows the ID itself, and is as wide.
    const typed = super.getText_();
    if (typed !== null) {
      return typed;
    }
    const raw = String(this.getValue() ?? "");
    const id = raw.trim();
    if (id === "") {
      return raw;
    }
    for (const { choices } of discordChoices(currentResources, this.resourceKind)) {
      const found = choices.find((choice) => choice.id === id);
      if (found) {
        return found.name;
      }
    }
    return raw;
  }

  protected override showEditor_(event?: Event, quietInput?: boolean): void {
    super.showEditor_(event, quietInput);
    const block = this.getSourceBlock();
    // On phones, Blockly asks for the text in a dialog of its own instead.
    if (!block || !(this.htmlInput_ instanceof HTMLInputElement)) {
      return;
    }
    // From the name it showed to the ID it edits, the field changes width.
    this.forceRerender();
    this.resizeEditor_();
    openFieldSession(
      {
        kind: "resource",
        container: document.createElement("div"),
        field: this,
        block,
        resource: this.resourceKind,
        input: this.htmlInput_,
        pick: (value) => {
          this.setEditorValue_(value);
          Blockly.WidgetDiv.hideIfOwner(this);
          Blockly.DropDownDiv.hideIfOwner(this);
        },
      },
      false,
    );
  }
}

let pickerFieldRegistered = false;

export function registerDiscordPickerField(): void {
  if (!pickerFieldRegistered) {
    pickerFieldRegistered = true;
    Blockly.fieldRegistry.register("field_discord_resource", FieldDiscordResource);
  }
}
