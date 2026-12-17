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
      "Large image shown at the bottom of the embed (http:// or https://). An image of your Cloud works too.",
  },
  {
    type: "embed_thumbnail",
    args0: [{ type: "field_input", name: "URL", text: "" }],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    tooltip:
      "Small image shown at the top-right of the embed (http:// or https://). An image of your Cloud works too.",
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
    previousStatement: ["component", "section_accessory"],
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
    previousStatement: ["component", "section_accessory"],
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
      { type: "field_choices", name: "CHANNEL_FILTER", list: "channelTypes" },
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
    type: "layout_text",
    args0: [
      { type: "field_multiline_text", name: "CONTENT", text: "Message text", maxLength: 2000 },
    ],
    previousStatement: "component",
    nextStatement: "component",
    tooltip:
      "Text placed among the other components, with Discord formatting (# for a title). Like every layout block, it turns the message into a layout: its parts show in order, and it cannot have embeds or a poll.",
  },
  {
    type: "layout_section",
    args0: [
      { type: "field_multiline_text", name: "CONTENT", text: "Section text", maxLength: 2000 },
    ],
    args1: [{ type: "input_statement", name: "ACCESSORY", check: "section_accessory" }],
    previousStatement: "component",
    nextStatement: "component",
    tooltip: "Text with one image or one button on its right.",
  },
  {
    type: "layout_image",
    args0: [{ type: "field_input", name: "URL", text: "" }],
    args1: [
      { type: "field_input", name: "DESCRIPTION", text: "" },
      { type: "field_checkbox", name: "SPOILER", checked: false },
    ],
    previousStatement: ["layout_image", "section_accessory"],
    nextStatement: "layout_image",
    tooltip:
      "An image for a gallery or a section (http:// or https://). The URL can hold variables such as {user.avatar}; an image whose URL is empty when the message is sent is left out. An image of your Cloud works too.",
  },
  {
    type: "layout_gallery",
    args0: [{ type: "input_statement", name: "IMAGES", check: "layout_image" }],
    previousStatement: "component",
    nextStatement: "component",
    tooltip: "Shows 1 to 10 images together.",
  },
  {
    type: "layout_separator",
    args0: [
      { type: "field_checkbox", name: "LINE", checked: true },
      {
        type: "field_dropdown",
        name: "SPACE",
        options: [
          ["small", "small"],
          ["large", "large"],
        ],
      },
    ],
    previousStatement: "component",
    nextStatement: "component",
    tooltip: "Space between two components, with or without a line.",
  },
  {
    type: "layout_container",
    args0: [
      { type: "field_hex_color", name: "COLOR", text: "#5865F2" },
      { type: "field_checkbox", name: "SPOILER", checked: false },
    ],
    args1: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    previousStatement: "component",
    nextStatement: "component",
    tooltip:
      "A box around texts, sections, galleries, separators, buttons and menus, with a color on its side. It cannot hold another container. A message has at most 40 components in all.",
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
    args2: [
      { type: "field_optional_number", name: "MIN_LENGTH", text: "" },
      { type: "field_optional_number", name: "MAX_LENGTH", text: "" },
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
