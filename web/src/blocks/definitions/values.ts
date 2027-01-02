/** Text, numbers, lists, dates and other values. */
import { REPLACEMENTS_MUTATOR } from "../collectionSlots.ts";

const TEXT_BASE_OPTIONS = [
  ["base 2", "base2"],
  ["base 8", "base8"],
  ["base 10", "base10"],
  ["base 16", "base16"],
  ["base 32", "base32"],
  ["base 58", "base58"],
  ["base 64", "base64"],
  ["base 64 for web addresses", "base64_url"],
];

export const valueBlocks = [
  {
    type: "value_text_op",
    args0: [
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["length", "length"],
          ["uppercase", "uppercase"],
          ["lowercase", "lowercase"],
          ["trim spaces", "trim"],
          ["capitalize", "capitalize"],
          ["title case", "title_case"],
          ["reverse", "reverse"],
          ["URL encode", "url_encode"],
          ["URL decode", "url_decode"],
          ["Base64 encode", "base64_encode"],
          ["Base64 decode", "base64_decode"],
          ["SHA-256 hash", "sha256"],
          ["escape Markdown", "escape_markdown"],
          ["escape mentions", "escape_mentions"],
          ["strip mentions", "strip_mentions"],
          ["strip Markdown", "strip_markdown"],
          ["sanitize text", "sanitize_text"],
          ["truncate to Discord message limit", "truncate_discord_message"],
        ],
      },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip:
      "Measures text length, formats text, removes unsafe control characters, or clamps text to Discord's 2,000-character message limit.",
  },
  {
    type: "value_text_replace",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "FROM" },
      { type: "input_value", name: "TO" },
    ],
    inputsInline: true,
    tooltip: "Replaces every occurrence of a substring with another value.",
  },
  {
    type: "value_text_replace_first",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "FROM" },
      { type: "input_value", name: "TO" },
    ],
    inputsInline: true,
    tooltip: "Replaces only the first occurrence of a substring.",
  },
  {
    type: "value_text_replace_many",
    args0: [{ type: "input_value", name: "TEXT" }],
    inputsInline: true,
    mutator: REPLACEMENTS_MUTATOR,
    tooltip:
      "Replaces several texts at once, each with the one after its arrow. Use + and − to add or remove a line. Everything is replaced in one pass, so the order of the lines changes nothing.",
  },
  {
    type: "value_html_to_markdown",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip:
      "Turns HTML into Discord Markdown: paragraphs, titles, lists, links, bold, italics, quotes and code. Entities such as &quot; are read too.",
  },
  {
    type: "value_markdown_to_html",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip:
      "Turns Discord Markdown into HTML. The rest of the text is escaped. Reads up to 4,096 characters.",
  },
  {
    type: "value_strip_html",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip:
      "Keeps the text of HTML, without its tags. Each paragraph, list item and row gets its own line.",
  },
  {
    type: "value_decode_html",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip:
      "Reads HTML entities: &lt; becomes < and &#39; becomes an apostrophe. Tags stay as they are.",
  },
  {
    type: "value_escape_html",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Writes &, <, > and quotes as HTML entities, so that a page shows the text as it is.",
  },
  {
    type: "value_text_case",
    args0: [
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["camelCase", "camel_case"],
          ["snake_case", "snake_case"],
          ["kebab-case", "kebab_case"],
        ],
      },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip:
      "Writes a text as the name of a key or of a channel, without accents: My first key is myFirstKey, my_first_key or my-first-key.",
  },
  {
    type: "value_slug",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip:
      "Writes a text as the end of a web address: lowercase letters and digits without accents, with - between words.",
  },
  {
    type: "value_remove_accents",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip:
      "Writes é as e and ç as c, to compare or search texts. Other alphabets stay as they are.",
  },
  {
    type: "value_text_between",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "START" },
      { type: "input_value", name: "END" },
    ],
    inputsInline: true,
    tooltip:
      "The text after the first start, up to the next end. Leave the start or the end empty to begin or finish with the text. Empty when one is not found.",
  },
  {
    type: "value_url_part",
    args0: [
      {
        type: "field_dropdown",
        name: "PART",
        options: [
          ["domain", "domain"],
          ["path", "path"],
          ["end of the path", "last_segment"],
        ],
      },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip:
      "Reads a part of a web address. The end of the path is what follows its last /. Empty when the text is not an http or https address.",
  },
  {
    type: "value_url_parameter",
    args0: [
      { type: "input_value", name: "NAME" },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip:
      "Reads what follows ?name= or &name= in a web address. Empty when the address does not have it.",
  },
  {
    type: "value_text_hash",
    args0: [
      {
        type: "field_dropdown",
        name: "ALGORITHM",
        options: [
          ["MD5", "md5"],
          ["SHA-1", "sha1"],
          ["SHA-256", "sha256"],
          ["SHA-512", "sha512"],
          ["CRC32", "crc32"],
        ],
      },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip:
      "Gives the same short code each time for the same text. Do not keep passwords this way: MD5, SHA-1 and CRC32 only check that a text has not changed.",
  },
  {
    type: "value_text_hmac",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "KEY" },
      {
        type: "field_dropdown",
        name: "ALGORITHM",
        options: [
          ["SHA-256", "sha256"],
          ["SHA-512", "sha512"],
        ],
      },
      {
        type: "field_dropdown",
        name: "ENCODING",
        options: [
          ["hexadecimal", "hex"],
          ["base 64", "base64"],
        ],
      },
    ],
    inputsInline: true,
    tooltip:
      "Signs a text with a key, for services that ask for an HMAC signature. The key cannot be a secret of the bot: anyone who can open its blocks can read it.",
  },
  {
    type: "value_text_encode",
    args0: [
      {
        type: "field_dropdown",
        name: "BASE",
        options: TEXT_BASE_OPTIONS,
      },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip:
      "Writes the bytes of a text in a base: Hi is 4869 in base 16. Reads up to 4,096 characters.",
  },
  {
    type: "value_text_decode",
    args0: [
      {
        type: "field_dropdown",
        name: "BASE",
        options: TEXT_BASE_OPTIONS,
      },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip:
      "Reads a text back from a base: 4869 in base 16 is Hi. Fails when it is not valid in this base.",
  },
  {
    type: "value_text_substring",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "START" },
      { type: "input_value", name: "LENGTH" },
    ],
    inputsInline: true,
    tooltip: "Returns characters from a zero-based index, safely stopping at the end.",
  },
  {
    type: "value_text_char_at",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "INDEX" },
    ],
    inputsInline: true,
    tooltip:
      "Returns one character at a zero-based index, or empty text when it is outside the value.",
  },
  {
    type: "value_text_index_of",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "SEARCH" },
    ],
    inputsInline: true,
    tooltip: "Returns the zero-based character index, or -1 when the text is absent.",
  },
  {
    type: "value_text_truncate",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "LENGTH" },
      { type: "field_input", name: "SUFFIX", text: "…" },
    ],
    inputsInline: true,
    tooltip:
      "Shortens text to the requested character count, adding a suffix only when it was shortened.",
  },
  {
    type: "value_text_pad",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "LENGTH" },
      { type: "input_value", name: "FILL" },
      {
        type: "field_dropdown",
        name: "SIDE",
        options: [
          ["start", "start"],
          ["end", "end"],
        ],
      },
    ],
    inputsInline: true,
    tooltip: "Pads text until it reaches the requested character length.",
  },
  {
    type: "value_text_repeat",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "COUNT" },
    ],
    inputsInline: true,
    tooltip: "Repeats text safely, up to Discord’s message length.",
  },
  {
    type: "value_parse_number",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "field_checkbox", name: "INTEGER", checked: false },
    ],
    inputsInline: true,
    tooltip:
      "Parses text, a boolean, or a number into an exact decimal. Whole number drops the fractional part.",
  },
  {
    type: "value_number_base",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "FROM" },
      { type: "input_value", name: "TO" },
    ],
    inputsInline: true,
    tooltip:
      "Writes a whole number in another base, from 2 to 36: 255 in base 10 is FF in base 16. Fails when a digit does not exist in the first base.",
  },
  {
    type: "value_format_number",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "DECIMALS" },
    ],
    inputsInline: true,
    tooltip: "Formats with comma grouping and 0 to 6 decimal places.",
  },
  {
    type: "value_parse_boolean",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Returns true for true, yes, 1, or on (ignoring case and surrounding spaces).",
  },
  {
    type: "value_random_choice",
    args0: [{ type: "field_input", name: "ITEMS", text: "Heads, Tails" }],
    tooltip: "Picks one random item from a comma-separated list (1 to 50 entries).",
  },
  {
    type: "value_random_choice_weighted",
    args0: [
      { type: "input_value", name: "ITEMS" },
      { type: "input_value", name: "WEIGHTS" },
    ],
    inputsInline: true,
    tooltip:
      "Picks from matching list positions. Only positive whole-number weights are used; no valid pair returns null.",
  },
  {
    type: "value_discord_timestamp",
    args0: [
      { type: "input_value", name: "OFFSET" },
      {
        type: "field_dropdown",
        name: "STYLE",
        options: [
          ["relative (in 5m)", "relative"],
          ["short time (16:20)", "short_time"],
          ["long time (16:20:30)", "long_time"],
          ["short date (20/04/2026)", "short_date"],
          ["long date (20 April 2026)", "long_date"],
          ["date & time", "short_date_time"],
          ["weekday, date & time", "long_date_time"],
        ],
      },
    ],
    inputsInline: true,
    tooltip: "Builds a localized Discord <t:UNIX:style> tag offset in seconds from the event time.",
  },
  {
    type: "value_date_now",
    tooltip: "Returns the event time as Unix seconds. The value stays stable for the whole run.",
  },
  {
    type: "value_date_parse_iso",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Parses an ISO-8601 timestamp or a YYYY-MM-DD date in UTC into Unix seconds.",
  },
  {
    type: "value_date_from_parts",
    args0: [
      { type: "input_value", name: "YEAR" },
      { type: "input_value", name: "MONTH" },
      { type: "input_value", name: "DAY" },
      { type: "input_value", name: "HOUR" },
      { type: "input_value", name: "MINUTE" },
      { type: "input_value", name: "SECOND" },
    ],
    inputsInline: true,
    tooltip:
      "Creates a UTC Unix timestamp from validated year, month, day, hour, minute, and second components.",
  },
  {
    type: "value_date_from_parts_timezone",
    args0: [
      { type: "input_value", name: "YEAR" },
      { type: "input_value", name: "MONTH" },
      { type: "input_value", name: "DAY" },
      { type: "input_value", name: "HOUR" },
      { type: "input_value", name: "MINUTE" },
      { type: "input_value", name: "SECOND" },
      { type: "input_value", name: "TIMEZONE" },
    ],
    inputsInline: true,
    tooltip:
      "Creates a timestamp from local components in an IANA timezone. Ambiguous autumn times use the earlier instant; nonexistent spring times are rejected.",
  },
  {
    type: "value_date_add",
    args0: [
      { type: "input_value", name: "TIMESTAMP" },
      { type: "input_value", name: "AMOUNT" },
      {
        type: "field_dropdown",
        name: "UNIT",
        options: [
          ["seconds", "seconds"],
          ["minutes", "minutes"],
          ["hours", "hours"],
          ["days", "days"],
        ],
      },
    ],
    inputsInline: true,
    tooltip: "Adds a fixed UTC duration to a Unix timestamp.",
  },
  {
    type: "value_date_difference",
    args0: [
      { type: "input_value", name: "FROM" },
      { type: "input_value", name: "TO" },
      {
        type: "field_dropdown",
        name: "UNIT",
        options: [
          ["seconds", "seconds"],
          ["minutes", "minutes"],
          ["hours", "hours"],
          ["days", "days"],
        ],
      },
    ],
    inputsInline: true,
    tooltip: "Returns the signed whole-unit difference between Unix timestamps.",
  },
  {
    type: "value_date_part",
    args0: [
      { type: "input_value", name: "TIMESTAMP" },
      {
        type: "field_dropdown",
        name: "PART",
        options: [
          ["day", "day"],
          ["month", "month"],
          ["year", "year"],
          ["hour", "hour"],
          ["minute", "minute"],
          ["weekday (Mon=1)", "weekday"],
        ],
      },
    ],
    inputsInline: true,
    tooltip: "Reads a UTC calendar component from a Unix timestamp.",
  },
  {
    type: "value_date_part_timezone",
    args0: [
      { type: "input_value", name: "TIMESTAMP" },
      {
        type: "field_dropdown",
        name: "PART",
        options: [
          ["day", "day"],
          ["month", "month"],
          ["year", "year"],
          ["hour", "hour"],
          ["minute", "minute"],
          ["weekday (Mon=1)", "weekday"],
        ],
      },
      { type: "input_value", name: "TIMEZONE" },
    ],
    inputsInline: true,
    tooltip:
      "Reads a calendar component in an IANA timezone, including daylight-saving transitions.",
  },
  {
    type: "value_date_format",
    args0: [
      { type: "input_value", name: "TIMESTAMP" },
      {
        type: "field_dropdown",
        name: "FORMAT",
        options: [
          ["ISO-8601", "iso"],
          ["date", "date"],
          ["time", "time"],
          ["date and time", "date_time"],
        ],
      },
    ],
    inputsInline: true,
    tooltip: "Formats a Unix timestamp in UTC.",
  },
  {
    type: "value_date_format_offset",
    args0: [
      { type: "input_value", name: "TIMESTAMP" },
      {
        type: "field_dropdown",
        name: "FORMAT",
        options: [
          ["ISO-8601", "iso"],
          ["date", "date"],
          ["time", "time"],
          ["date and time", "date_time"],
        ],
      },
      { type: "input_value", name: "OFFSET" },
    ],
    inputsInline: true,
    tooltip:
      "Converts a timestamp to a fixed UTC offset (-840 to 840 minutes). It does not apply daylight-saving rules.",
  },
  {
    type: "value_date_format_timezone",
    args0: [
      { type: "input_value", name: "TIMESTAMP" },
      {
        type: "field_dropdown",
        name: "FORMAT",
        options: [
          ["ISO-8601", "iso"],
          ["date", "date"],
          ["time", "time"],
          ["date and time", "date_time"],
        ],
      },
      { type: "input_value", name: "TIMEZONE" },
    ],
    inputsInline: true,
    tooltip:
      "Formats a timestamp in an IANA timezone such as Europe/Paris, including daylight-saving transitions.",
  },
  {
    type: "value_date_boundary",
    args0: [
      { type: "input_value", name: "TIMESTAMP" },
      {
        type: "field_dropdown",
        name: "BOUNDARY",
        options: [
          ["start", "start"],
          ["end", "end"],
        ],
      },
    ],
    inputsInline: true,
    tooltip: "Returns 00:00:00 or 23:59:59 UTC on the same calendar day.",
  },
  {
    type: "value_date_boundary_timezone",
    args0: [
      { type: "input_value", name: "TIMESTAMP" },
      {
        type: "field_dropdown",
        name: "BOUNDARY",
        options: [
          ["start", "start"],
          ["end", "end"],
        ],
      },
      { type: "input_value", name: "TIMEZONE" },
    ],
    inputsInline: true,
    tooltip:
      "Returns the start or end of the local calendar day in an IANA timezone, including daylight-saving transitions.",
  },
  {
    type: "value_discord_timestamp_at",
    args0: [
      { type: "input_value", name: "TIMESTAMP" },
      {
        type: "field_dropdown",
        name: "STYLE",
        options: [
          ["relative (in 5m)", "relative"],
          ["short time (16:20)", "short_time"],
          ["long time (16:20:30)", "long_time"],
          ["short date (20/04/2026)", "short_date"],
          ["long date (20 April 2026)", "long_date"],
          ["date & time", "short_date_time"],
          ["weekday, date & time", "long_date_time"],
        ],
      },
    ],
    inputsInline: true,
    tooltip: "Builds a localized Discord <t:UNIX:style> tag from a Unix timestamp.",
  },
  {
    type: "value_concat",
    args0: [
      { type: "input_value", name: "LEFT" },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    tooltip: "Joins two values together as text (up to 2000 characters).",
  },
  {
    type: "value_coalesce",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "FALLBACK" },
    ],
    inputsInline: true,
    tooltip: "Returns the first value when non-empty, or the fallback otherwise.",
  },
  {
    type: "value_type_of",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Returns null, boolean, integer, decimal, text, list, or object.",
  },
  {
    type: "value_length_of",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Counts text characters, list items, or object fields. Other values have length zero.",
  },
  {
    type: "value_list_length",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
    ],
    inputsInline: true,
    tooltip: "Counts non-empty items in a delimited list.",
  },
  {
    type: "value_list_get",
    args0: [
      { type: "input_value", name: "INDEX" },
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
    ],
    inputsInline: true,
    tooltip: "Gets the 1-based item from a delimited list (empty text if out of range).",
  },
  {
    type: "value_list_append",
    args0: [
      { type: "input_value", name: "ITEM" },
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
      { type: "field_checkbox", name: "UNIQUE", checked: true },
    ],
    inputsInline: true,
    tooltip: "Appends an item to a delimited list (skipping duplicates when unique is checked).",
  },
  {
    type: "value_list_remove",
    args0: [
      { type: "input_value", name: "ITEM" },
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
      { type: "field_checkbox", name: "CASE_SENSITIVE", checked: false },
    ],
    inputsInline: true,
    tooltip: "Removes matching items from a delimited list.",
  },
  {
    type: "value_list_split",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "field_input", name: "SEPARATOR", text: "," },
    ],
    inputsInline: true,
    tooltip: "Creates a list from text. Items keep their original types only after JSON parsing.",
  },
  {
    type: "value_list_join",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: ", " },
    ],
    inputsInline: true,
    tooltip: "Converts a list into text.",
  },
  {
    type: "value_csv_parse",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Parses comma-separated text, including quoted commas and escaped quotes.",
  },
  {
    type: "value_csv_stringify",
    args0: [{ type: "input_value", name: "LIST" }],
    inputsInline: true,
    tooltip: "Converts a list to CSV, quoting commas, quotes, and line breaks.",
  },
  {
    type: "value_list_first",
    args0: [{ type: "input_value", name: "LIST" }],
    inputsInline: true,
    tooltip: "Returns null if the list is empty.",
  },
  {
    type: "value_list_last",
    args0: [{ type: "input_value", name: "LIST" }],
    inputsInline: true,
    tooltip: "Returns null if the list is empty.",
  },
  {
    type: "value_list_slice",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "input_value", name: "START" },
      { type: "input_value", name: "LENGTH" },
    ],
    inputsInline: true,
    tooltip: "Returns a zero-based slice of a list.",
  },
  {
    type: "value_list_reverse",
    args0: [{ type: "input_value", name: "LIST" }],
    inputsInline: true,
    tooltip: "Returns a reversed copy of the list.",
  },
  {
    type: "value_list_sort",
    args0: [{ type: "input_value", name: "LIST" }],
    inputsInline: true,
    tooltip: "Sorts list values by their displayed text.",
  },
  {
    type: "value_list_shuffle",
    args0: [{ type: "input_value", name: "LIST" }],
    inputsInline: true,
    tooltip: "Returns a random ordering of a list.",
  },
  {
    type: "value_list_unique",
    args0: [{ type: "input_value", name: "LIST" }],
    inputsInline: true,
    tooltip: "Keeps the first occurrence of every exactly equal value.",
  },
  {
    type: "value_list_filter_empty",
    args0: [{ type: "input_value", name: "LIST" }],
    inputsInline: true,
    tooltip: "Removes null, empty and whitespace-only list values.",
  },
  {
    type: "value_list_length_native",
    args0: [{ type: "input_value", name: "LIST" }],
    inputsInline: true,
    tooltip: "Counts every item in a list.",
  },
  {
    type: "value_list_index_of",
    args0: [
      { type: "input_value", name: "ITEM" },
      { type: "input_value", name: "LIST" },
    ],
    inputsInline: true,
    tooltip: "Returns the zero-based index, or -1 when the value is absent.",
  },
  {
    type: "value_list_set",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "input_value", name: "INDEX" },
      { type: "input_value", name: "ITEM" },
    ],
    inputsInline: true,
    tooltip: "Returns a copy with an existing zero-based item replaced.",
  },
  {
    type: "value_list_append_native",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "input_value", name: "ITEM" },
    ],
    inputsInline: true,
    tooltip: "Returns a new list with the item appended.",
  },
  {
    type: "value_list_concat",
    args0: [
      { type: "input_value", name: "LEFT" },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    tooltip: "Returns a new list containing the first list followed by the second.",
  },
  {
    type: "value_list_count_value",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "input_value", name: "ITEM" },
    ],
    inputsInline: true,
    tooltip: "Counts exact matching values in a list.",
  },
  {
    type: "value_list_remove_value",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "input_value", name: "ITEM" },
    ],
    inputsInline: true,
    tooltip: "Returns a new list with every exact matching item removed.",
  },
  {
    type: "value_list_remove_at",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "input_value", name: "INDEX" },
    ],
    inputsInline: true,
    tooltip: "Returns a copy without the zero-based item, if present.",
  },
  {
    type: "value_rss_field",
    args0: [
      {
        type: "field_dropdown",
        name: "PATH",
        options: [
          ["title", "title"],
          ["link", "link"],
          ["description", "description"],
          ["publication date", "published"],
          ["author", "author"],
          ["item ID", "id"],
          ["feed URL", "feed"],
        ],
      },
    ],
    tooltip:
      "Read title, link, id, published, author, description or feed from the new RSS or Atom item.",
  },
  {
    type: "value_rss_parse",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip:
      "Parse RSS or Atom text into an object containing title, hub, topic and the items list.",
  },
  {
    type: "value_xml_parse",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip:
      "Convert XML to an object. Each element has a name, attributes and an ordered children list containing text and elements.",
  },
  {
    type: "value_xml_stringify",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip:
      "Convert an object with name, attributes and children to XML, escaping text and attribute values.",
  },
  {
    type: "value_json_parse",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Creates a typed list or object from valid JSON.",
  },
  {
    type: "value_json_stringify",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Converts a value into JSON text.",
  },
  {
    type: "value_json_path",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "PATH" },
    ],
    inputsInline: true,
    tooltip: "Reads an object or list with a simple path such as profile.name or items[0].",
  },
  {
    type: "value_object_create",
    args0: [
      { type: "input_value", name: "KEY" },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip: "Creates a one-field object; add more with “object … with key”.",
  },
  {
    type: "value_object_get",
    args0: [
      { type: "input_value", name: "OBJECT" },
      { type: "input_value", name: "KEY" },
    ],
    inputsInline: true,
    tooltip: "Returns null when the field does not exist.",
  },
  {
    type: "value_object_set",
    args0: [
      { type: "input_value", name: "OBJECT" },
      { type: "input_value", name: "KEY" },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip: "Returns a copy with the field added or replaced.",
  },
  {
    type: "value_object_remove",
    args0: [
      { type: "input_value", name: "OBJECT" },
      { type: "input_value", name: "KEY" },
    ],
    inputsInline: true,
    tooltip: "Returns a copy without the field.",
  },
  {
    type: "value_object_keys",
    args0: [{ type: "input_value", name: "OBJECT" }],
    inputsInline: true,
    tooltip: "Returns the object's keys as a list.",
  },
  {
    type: "value_object_values",
    args0: [{ type: "input_value", name: "OBJECT" }],
    inputsInline: true,
    tooltip: "Returns the object's values as a list, ordered by key.",
  },
  {
    type: "value_object_entries",
    args0: [{ type: "input_value", name: "OBJECT" }],
    inputsInline: true,
    tooltip: "Returns {key, value} objects as a list, ordered by key.",
  },
  {
    type: "value_object_merge",
    args0: [
      { type: "input_value", name: "LEFT" },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    tooltip:
      "Combines two objects. Fields in the second object replace matching fields in the first.",
  },
];
