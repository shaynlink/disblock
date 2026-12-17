/** Embeds, buttons, select menus and other message parts. */
export const messageBlocks = [
  {
    type: "embed",
    args0: [{ type: "field_input", name: "TITLE", text: "Title" }],
    args1: [
      { type: "field_multiline_text", name: "DESCRIPTION", text: "Message text", maxLength: 4096 },
    ],
    args2: [
      { type: "field_hex_color", name: "COLOR", text: "#5865F2" },
      { type: "field_checkbox", name: "TIMESTAMP", checked: false },
    ],
    args3: [{ type: "input_statement", name: "PARTS", check: "embed_part" }],
    previousStatement: "embed",
    nextStatement: "embed",
    tooltip: "A rich Discord embed card. Color is a hex code like #5865F2.",
  },
  {
    type: "embed_field",
    args0: [
      { type: "field_input", name: "NAME", text: "Field" },
      { type: "field_multiline_text", name: "VALUE", text: "Value", maxLength: 1024 },
      { type: "field_checkbox", name: "INLINE", checked: false },
    ],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    tooltip: "Add a field to the embed (up to 25).",
  },
  {
    type: "embed_author",
    args0: [
      { type: "field_input", name: "NAME", text: "{user.name}" },
      { type: "field_input", name: "ICON_URL", text: "" },
    ],
    args1: [{ type: "field_input", name: "URL", text: "" }],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    tooltip: "Set the author header of the embed.",
  },
  {
    type: "embed_footer",
    args0: [
      { type: "field_input", name: "TEXT", text: "Footer" },
      { type: "field_input", name: "ICON_URL", text: "" },
    ],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    tooltip: "Set the footer text of the embed.",
  },
  {
    type: "embed_image",
    args0: [{ type: "field_input", name: "URL", text: "" }],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    tooltip:
      "Large image shown at the bottom of the embed: one from your Cloud, or an address (http:// or https://).",
  },
  {
    type: "embed_thumbnail",
    args0: [{ type: "field_input", name: "URL", text: "" }],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    tooltip:
      "Small image shown at the top-right of the embed: one from your Cloud, or an address (http:// or https://).",
  },
  {
    type: "embed_url",
    args0: [{ type: "field_input", name: "URL", text: "" }],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    tooltip: "Makes the embed title a clickable link (http:// or https://).",
  },
  {
    type: "component_button",
    args0: [
      { type: "field_input", name: "LABEL", text: "Click me" },
      {
        type: "field_dropdown",
        name: "STYLE",
        options: [
          ["blue", "primary"],
          ["grey", "secondary"],
          ["green", "success"],
          ["red", "danger"],
        ],
      },
      { type: "field_input", name: "ID", text: "verify" },
    ],
    args1: [
      { type: "field_input", name: "EMOJI", text: "" },
      { type: "field_checkbox", name: "DISABLED", checked: false },
    ],
    previousStatement: "component",
    nextStatement: "component",
    tooltip: "An interactive button. Handle clicks with “when button … is clicked”.",
  },
  {
    type: "component_link_button",
    args0: [
      { type: "field_input", name: "LABEL", text: "Open link" },
      { type: "field_input", name: "URL", text: "https://example.com" },
    ],
    args1: [
      { type: "field_input", name: "EMOJI", text: "" },
      { type: "field_checkbox", name: "DISABLED", checked: false },
    ],
    previousStatement: "component",
    nextStatement: "component",
    tooltip: "Opens a web URL when clicked (does not trigger the bot).",
  },
  {
    type: "component_select_menu",
    args0: [
      { type: "field_input", name: "ID", text: "menu" },
      { type: "field_input", name: "PLACEHOLDER", text: "Choose an option…" },
    ],
    args1: [
      { type: "field_number", name: "MIN", value: 1, min: 1, max: 25, precision: 1 },
      { type: "field_number", name: "MAX", value: 1, min: 1, max: 25, precision: 1 },
      { type: "field_checkbox", name: "DISABLED", checked: false },
    ],
    args2: [{ type: "input_statement", name: "OPTIONS", check: "select_option" }],
    previousStatement: "component",
    nextStatement: "component",
    tooltip:
      "A dropdown menu (up to 25 options). Handle choices with “when a choice is made in menu …”.",
  },
  {
    type: "component_entity_select_menu",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["members", "user"],
          ["roles", "role"],
          ["members & roles", "mentionable"],
          ["channels", "channel"],
        ],
      },
      { type: "field_input", name: "ID", text: "entity_menu" },
      { type: "field_input", name: "PLACEHOLDER", text: "Pick from server…" },
    ],
    args1: [
      {
        type: "field_dropdown",
        name: "CHANNEL_FILTER",
        options: [
          ["any", "any"],
          ["text only", "text"],
          ["voice only", "voice"],
          ["announcements", "announcement"],
          ["forums", "forum"],
          ["stage channels", "stage"],
          ["categories", "category"],
          ["media channels", "media"],
        ],
      },
      { type: "field_number", name: "MIN", value: 1, min: 1, max: 25, precision: 1 },
      { type: "field_number", name: "MAX", value: 1, min: 1, max: 25, precision: 1 },
      { type: "field_checkbox", name: "DISABLED", checked: false },
    ],
    previousStatement: "component",
    nextStatement: "component",
    tooltip:
      "Auto-populated Discord picker for members, roles, or channels. Handle choices with “when a choice is made in menu …” and use {selected}.",
  },
  {
    type: "select_option",
    args0: [
      { type: "field_input", name: "LABEL", text: "Option 1" },
      { type: "field_input", name: "VALUE", text: "option_1" },
    ],
    args1: [
      { type: "field_input", name: "DESCRIPTION", text: "" },
      { type: "field_input", name: "EMOJI", text: "" },
      { type: "field_checkbox", name: "DEFAULT", checked: false },
    ],
    previousStatement: "select_option",
    nextStatement: "select_option",
    tooltip: "One choice in a select menu. Its value becomes {selected} when chosen.",
  },
  {
    type: "component_new_row",
    previousStatement: "component",
    nextStatement: "component",
    tooltip: "Starts a new line of buttons below the previous ones (up to 5 rows per message).",
  },
  {
    type: "show_modal",
    args0: [
      { type: "field_input", name: "ID", text: "feedback_modal" },
      { type: "field_input", name: "TITLE", text: "Send feedback" },
    ],
    args1: [{ type: "input_statement", name: "INPUTS", check: "modal_input" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Opens a popup form (must be the first response on a command, button, or select menu). Handle submissions with “when form … is submitted”.",
  },
  {
    type: "modal_text_input",
    args0: [
      { type: "field_input", name: "ID", text: "details" },
      { type: "field_input", name: "LABEL", text: "Details" },
      {
        type: "field_dropdown",
        name: "STYLE",
        options: [
          ["short line", "short"],
          ["paragraph", "paragraph"],
        ],
      },
    ],
    args1: [
      { type: "field_input", name: "PLACEHOLDER", text: "" },
      { type: "field_multiline_text", name: "VALUE", text: "", maxLength: 4000 },
      { type: "field_checkbox", name: "REQUIRED", checked: true },
    ],
    previousStatement: "modal_input",
    nextStatement: "modal_input",
    tooltip: "A text field inside a modal (up to 5 per modal). Read it on submit with {modal.ID}.",
  },
  {
    type: "react",
    args0: [{ type: "field_input", name: "EMOJI", text: "👍" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "A unicode emoji, or a custom one written name:id.",
  },
];
