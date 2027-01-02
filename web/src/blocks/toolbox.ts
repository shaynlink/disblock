/** Blockly's toolbox, built from the palette in one language. */
import type * as Blockly from "blockly";
import type { Locale } from "../i18n/locales.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { type Say, sayIn } from "../lib/say.ts";
import { PALETTE } from "./palette.ts";
import { number, slotDefault, text } from "./slotDefaults.ts";
import { VALUE_SIGNATURES } from "./valueTypes.ts";
import { inEachLocale, pairText, translated } from "../i18n/catalog.ts";

type BlockState = Blockly.serialization.blocks.State;
type ConnectionState = Blockly.serialization.blocks.ConnectionState;

/** What the palette's blocks start with, beyond each field's own default. */
const startingStates = (say: Say): Readonly<Record<string, Omit<BlockState, "type">>> => ({
  logic_switch_three: { inputs: { CASE1: text("1"), CASE2: text("2"), CASE3: text("3") } },
  logic_compare: { inputs: { RIGHT: text("10") } },
  logic_ternary: {
    inputs: { WHEN_TRUE: text(say("yes", "oui")), WHEN_FALSE: text(say("no", "non")) },
  },
  logic_between: { inputs: { MIN: number(1), MAX: number(10) } },
  logic_list_contains: { inputs: { LIST: text("alpha, beta, gamma"), ITEM: text("beta") } },
  value_random: { inputs: { MIN: number(1), MAX: number(6) } },
  value_random_decimal: { inputs: { MIN: number(0), MAX: number(1) } },
  value_clamp: { inputs: { MIN: number(0), MAX: number(100) } },
  value_map_range: {
    inputs: { FROM_MAX: number(100), TO_MAX: number(10) },
  },
  value_math: { inputs: { LEFT: number(1), RIGHT: number(1) } },
  value_number_binary: { inputs: { LEFT: number(2), RIGHT: number(3) } },
  value_format_number: { inputs: { DECIMALS: number(2) } },
  value_decimal: { fields: { VALUE: "12.50" } },
  value_text_op: { fields: { OP: "uppercase" }, inputs: { VALUE: text("{user.name}") } },
  value_text_replace: {
    inputs: {
      TEXT: text(say("Hello {user.name}", "Bonjour {user.name}")),
      FROM: text(say("Hello", "Bonjour")),
      TO: text(say("Welcome", "Bienvenue")),
    },
  },
  value_text_replace_first: {
    inputs: {
      TEXT: text(say("Hello {user.name}", "Bonjour {user.name}")),
      FROM: text(say("Hello", "Bonjour")),
      TO: text(say("Welcome", "Bienvenue")),
    },
  },
  value_text_replace_many: {
    extraState: { size: 2 },
    inputs: {
      TEXT: text("<p>{user.name}</p>"),
      FROM0: text("<p>"),
      TO0: text("**"),
      FROM1: text("</p>"),
      TO1: text("**"),
    },
  },
  value_html_to_markdown: { inputs: { VALUE: text("<b>{user.name}</b>") } },
  value_markdown_to_html: { inputs: { VALUE: text("**{user.name}**") } },
  value_strip_html: { inputs: { VALUE: text("<p>{user.name}</p>") } },
  value_decode_html: { inputs: { VALUE: text("&lt;3") } },
  value_escape_html: { inputs: { VALUE: text("<b>") } },
  value_text_case: { inputs: { VALUE: text("{user.name}") } },
  value_slug: { inputs: { VALUE: text("{user.name}") } },
  value_remove_accents: { inputs: { VALUE: text("{user.name}") } },
  value_text_between: {
    inputs: { TEXT: text("<b>{user.name}</b>"), START: text("<b>"), END: text("</b>") },
  },
  value_url_part: { inputs: { VALUE: text("https://example.com/blog/v1-0?page=2") } },
  value_url_parameter: {
    inputs: { NAME: text("page"), VALUE: text("https://example.com/blog/v1-0?page=2") },
  },
  value_text_hash: { fields: { ALGORITHM: "sha256" }, inputs: { VALUE: text("{user.id}") } },
  value_text_hmac: { inputs: { VALUE: text("{user.id}"), KEY: text("key") } },
  value_text_encode: { fields: { BASE: "base16" }, inputs: { VALUE: text("{user.name}") } },
  value_text_decode: { fields: { BASE: "base16" }, inputs: { VALUE: text("4869") } },
  value_number_base: { inputs: { VALUE: text("255"), FROM: number(10), TO: number(16) } },
  value_text_substring: { inputs: { LENGTH: number(10) } },
  value_text_truncate: { inputs: { LENGTH: number(100) } },
  value_text_pad: { inputs: { LENGTH: number(5), FILL: text("0") } },
  value_text_repeat: { inputs: { COUNT: number(3) } },
  value_concat: { inputs: { LEFT: text(say("Hello, ", "Bonjour, ")), RIGHT: text("{user}") } },
  value_coalesce: { inputs: { FALLBACK: text("default") } },
  value_discord_mention: { inputs: { ID: text("{user.id}") } },
  value_message_link: {
    inputs: {
      GUILD_ID: text("{server.id}"),
      CHANNEL_ID: text("{channel.id}"),
      MESSAGE_ID: text("{message.id}"),
    },
  },
  value_date_from_parts: { inputs: { YEAR: number(2027), MONTH: number(1), DAY: number(1) } },
  value_date_from_parts_timezone: {
    inputs: {
      YEAR: number(2027),
      MONTH: number(1),
      DAY: number(1),
      TIMEZONE: text("Europe/Paris"),
    },
  },
  value_date_add: { fields: { UNIT: "days" }, inputs: { AMOUNT: number(1), TIMESTAMP: now() } },
  value_date_difference: { inputs: { FROM: now(), TO: now() } },
  value_date_part: { inputs: { TIMESTAMP: now() } },
  value_date_part_timezone: { inputs: { TIMESTAMP: now(), TIMEZONE: text("Europe/Paris") } },
  value_date_format: { inputs: { TIMESTAMP: now() } },
  value_date_format_offset: { inputs: { TIMESTAMP: now(), OFFSET: number(60) } },
  value_date_format_timezone: { inputs: { TIMESTAMP: now(), TIMEZONE: text("Europe/Paris") } },
  value_date_boundary: { inputs: { TIMESTAMP: now() } },
  value_date_boundary_timezone: { inputs: { TIMESTAMP: now(), TIMEZONE: text("Europe/Paris") } },
  value_date_parse_iso: { inputs: { VALUE: text("2027-01-01T12:00:00Z") } },
  value_discord_timestamp: { inputs: { OFFSET: number(300) } },
  value_discord_timestamp_at: { inputs: { TIMESTAMP: now() } },
  value_list_length: { inputs: { LIST: text("a, b, c") } },
  value_list_get: { inputs: { INDEX: number(1), LIST: text("a, b, c") } },
  value_list_append: { inputs: { ITEM: text("new"), LIST: text("a, b") } },
  value_list_remove: { inputs: { ITEM: text("a"), LIST: text("a, b") } },
  value_list_split: { inputs: { TEXT: text("a,b,c") } },
  value_list_slice: { inputs: { LENGTH: number(3) } },
  value_xml_parse: { inputs: { VALUE: text('<note lang="en">Hello</note>') } },
  value_rss_parse: {
    inputs: { VALUE: text("<rss><channel><item><title>Hello</title></item></channel></rss>") },
  },
  value_json_parse: { inputs: { VALUE: text('{"points": 10}') } },
  value_json_path: { inputs: { PATH: text("user.name") } },
  value_list_of: {
    extraState: { size: 3 },
    inputs: { ITEM0: text("red"), ITEM1: text("green"), ITEM2: text("blue") },
  },
  value_object_of: {
    extraState: { size: 2 },
    fields: { KEY0: "name", KEY1: "level" },
    inputs: { VALUE0: text("{user.name}"), VALUE1: text("1") },
  },
  value_object_create: { inputs: { KEY: text("name"), VALUE: text("{user.name}") } },
  value_object_get: { inputs: { KEY: text("name") } },
  value_object_set: { inputs: { KEY: text("name") } },
  value_webhook_header: { inputs: { NAME: text("x-github-event") } },
  variable_change: { fields: { SCOPE: "member" }, inputs: { BY: number(1) } },
  variable_set: { fields: { SCOPE: "member" }, inputs: { VALUE: text("0") } },
  variable_get: { fields: { SCOPE: "member" } },
  variable_default: { fields: { SCOPE: "member" }, inputs: { FALLBACK: text("0") } },
  variable_delete: { fields: { SCOPE: "member" } },
  variable_set_ttl: { fields: { SCOPE: "member" }, inputs: { TTL: number(3600) } },
  variable_compare_and_set: { fields: { SCOPE: "member" } },
  variable_list_append: { fields: { SCOPE: "member" } },
  variable_list_remove: { fields: { SCOPE: "member" } },
  variable_object_set: { fields: { SCOPE: "member" } },
  stored_variable_set: { fields: { SCOPE: "member" }, inputs: { NAME: text("points_{user.id}") } },
  stored_variable: { fields: { SCOPE: "member" }, inputs: { NAME: text("points_{user.id}") } },
  variable_keys: { fields: { SCOPE: "guild" } },
  score_get: { fields: { SCOPE: "guild" }, inputs: { PARTICIPANT: text("{user.id}") } },
  scoreboard: { fields: { SCOPE: "guild" } },
  score_set: { fields: { SCOPE: "guild" }, inputs: { PARTICIPANT: text("{user.id}") } },
  score_change: {
    fields: { SCOPE: "guild" },
    inputs: { PARTICIPANT: text("{user.id}"), BY: number(1) },
  },
  remove_warning: { inputs: { NUMBER: number(1) } },
  storage_transaction: {
    inputs: {
      ACTIONS: {
        block: {
          type: "score_change",
          fields: { SCOPE: "guild", NAME: "xp" },
          inputs: { PARTICIPANT: text("{user.id}"), BY: number(10) },
        },
      },
    },
  },
  mutex_acquire: { fields: { SCOPE: "guild" }, inputs: { TTL: number(30) } },
  mutex_release: { fields: { SCOPE: "guild" } },
  message_poll: {
    inputs: {
      ANSWERS: {
        block: {
          type: "poll_answer",
          fields: { TEXT: say("Yes", "Oui"), EMOJI: "👍" },
          next: { block: { type: "poll_answer", fields: { TEXT: say("No", "Non"), EMOJI: "👎" } } },
        },
      },
    },
  },
  component_select_menu: {
    inputs: {
      OPTIONS: {
        block: {
          type: "select_option",
          fields: { LABEL: say("Option 1", "Option 1"), VALUE: "option_1" },
          next: {
            block: {
              type: "select_option",
              fields: { LABEL: say("Option 2", "Option 2"), VALUE: "option_2" },
            },
          },
        },
      },
    },
  },
  layout_section: {
    inputs: {
      ACCESSORY: { block: { type: "layout_image", fields: { URL: "{user.avatar}" } } },
    },
  },
  layout_gallery: { inputs: { IMAGES: { block: { type: "layout_image" } } } },
  layout_container: {
    inputs: {
      COMPONENTS: {
        block: { type: "layout_text", fields: { CONTENT: "# Title\nMessage text" } },
      },
    },
  },
  show_modal: {
    inputs: {
      INPUTS: {
        block: {
          type: "modal_text_input",
          fields: {
            ID: "details",
            LABEL: say("Details", "Détails"),
            STYLE: "paragraph",
            REQUIRED: true,
          },
        },
      },
    },
  },
  flow_wait_until: { inputs: { TIMESTAMP: now() } },
  flow_repeat: { inputs: { COUNT: number(3) } },
  flow_for_each: { inputs: { LIST: text(say("one, two, three", "un, deux, trois")) } },
  flow_cooldown: { inputs: { SECONDS: number(60) } },
  flow_throttle: { inputs: { SECONDS: number(60) } },
  flow_debounce: {
    inputs: { SECONDS: number(5), PAYLOAD: { block: { type: "value_empty_object" } } },
  },
  flow_increment_metric: { inputs: { BY: number(1) } },
  flow_assert: { inputs: { MESSAGE: text(say("Assertion failed", "La vérification a échoué")) } },
  flow_throw: { inputs: { MESSAGE: text(say("Error", "Erreur")) } },
  flow_schedule_task: {
    inputs: {
      TIMESTAMP: {
        block: {
          type: "value_date_add",
          fields: { UNIT: "hours" },
          inputs: { AMOUNT: number(1), TIMESTAMP: now() },
        },
      },
    },
  },
});

/** "Now", for a slot that takes a date: a number nobody should have to type. */
function now(): ConnectionState {
  return { ...number(0), block: { type: "value_date_now" } };
}

const startingStatesIn = inEachLocale((locale) => startingStates(sayIn(locale)));

/** A block as the palette offers it: every slot that can be typed in has its field. */
export function paletteState(type: string, locale: Locale): BlockState {
  const { inputs, ...start } = startingStatesIn(locale)[type] ?? {};
  const slots: Record<string, ConnectionState> = { ...inputs };
  for (const [name, slot] of Object.entries(VALUE_SIGNATURES[type]?.slots ?? {})) {
    const field = slots[name] ? null : slotDefault(slot);
    if (field) {
      slots[name] = field;
    }
  }
  return { type, ...start, ...(Object.keys(slots).length > 0 ? { inputs: slots } : {}) };
}

export function buildToolbox(locale: Locale): Blockly.utils.toolbox.ToolboxInfo {
  const names = translated(BLOCK_REFERENCE_COPY, "blockReference", locale).categories;
  return {
    kind: "categoryToolbox",
    contents: PALETTE.flatMap((section, index) => [
      ...(index > 0 ? [{ kind: "sep" }] : []),
      ...section.map(({ slug, colour, groups }) => ({
        kind: "category",
        toolboxitemid: slug,
        name: names[slug].name,
        colour,
        contents: groups.flatMap(({ name, blocks }) => [
          ...(name ? [{ kind: "label", text: pairText(name, locale) }] : []),
          ...blocks.map((type) => ({ kind: "block", ...paletteState(type, locale) })),
        ]),
      })),
    ]) as Blockly.utils.toolbox.ToolboxItemInfo[],
  };
}
