/** Which fields of the blocks hold a text the bot fills with variables, and when it does. */

/**
 * `message`: filled as the message is sent, so it also takes what the blocks above created.
 * `text`: filled before the first action runs.
 * `id`: a Discord ID, which may be the one of something created just before.
 * `fixed`: sent to Discord as typed; variables stay as they are written.
 */
export type TextUse = "message" | "text" | "id" | "fixed";

const NAMED_USES: Readonly<Record<Exclude<TextUse, "id">, Readonly<Record<string, string>>>> = {
  message: {
    reply: "CONTENT",
    reply_rich: "CONTENT",
    ask_confirmation: "CONTENT YES_LABEL NO_LABEL",
    show_pages: "TITLE",
    followup_interaction: "CONTENT",
    send_message: "CONTENT",
    send_rich_message: "CONTENT",
    send_temporary_message: "CONTENT",
    update_message: "CONTENT",
    edit_original_interaction_response: "CONTENT",
    edit_message: "CONTENT",
    execute_webhook: "CONTENT",
    direct_message_member: "CONTENT",
    message_attachment: "CONTENT",
    layout_text: "CONTENT",
    layout_section: "CONTENT",
    layout_image: "URL DESCRIPTION",
    embed: "TITLE DESCRIPTION",
    embed_field: "NAME VALUE",
    embed_author: "NAME",
    embed_footer: "TEXT",
    flow_webhook_response: "HEADERS BODY",
    flow_webhook_json_response: "HEADERS",
  },
  text: {
    message_poll: "QUESTION",
    poll_answer: "TEXT EMOJI",
    create_scheduled_event: "NAME LOCATION STARTS_AT DESCRIPTION",
    update_scheduled_event: "NAME DESCRIPTION",
    create_webhook: "NAME",
    update_webhook: "NAME",
    execute_webhook: "USERNAME",
    create_stage_instance: "TOPIC",
    update_stage_instance: "TOPIC",
    create_channel: "NAME TOPIC",
    create_temporary_voice: "NAME",
    update_channel: "NAME TOPIC",
    create_thread: "NAME",
    create_thread_from_message: "NAME",
    update_thread: "NAME",
    create_forum_post: "TITLE CONTENT",
    component_button: "LABEL EMOJI",
    component_link_button: "LABEL EMOJI",
    component_select_menu: "PLACEHOLDER",
    component_entity_select_menu: "PLACEHOLDER",
    select_option: "LABEL DESCRIPTION EMOJI",
    react: "EMOJI",
    clear_reactions: "EMOJI",
    remove_user_reaction: "EMOJI",
    show_modal: "TITLE",
    modal_text_input: "LABEL PLACEHOLDER VALUE",
    create_role: "NAME",
    update_role: "NAME",
    create_guild_sticker: "NAME DESCRIPTION TAGS",
    update_guild_sticker: "NAME DESCRIPTION TAGS",
    create_guild_emoji: "NAME",
    update_guild_emoji: "NAME",
    update_guild: "NAME",
    set_nickname: "NICKNAME",
    create_automod_rule: "NAME CUSTOM_MESSAGE",
    update_automod_rule: "NAME",
    flow_debug_log: "MESSAGE",
    flow_trace_branch: "LABEL",
    flow_measure_duration: "LABEL",
    flow_notify_owner: "MESSAGE",
    flow_http_request: "URL QUERY HEADERS BODY AUTH_VALUE",
    flow_http_json_request: "URL QUERY HEADERS AUTH_VALUE",
    flow_discord_read: "IDENTIFIER AUXILIARY_ID",
    value_text: "TEXT",
  },
  fixed: {
    embed_author: "ICON_URL URL",
    embed_footer: "ICON_URL",
    embed_image: "URL",
    embed_thumbnail: "URL",
    embed_url: "URL",
    component_button: "ID",
    component_link_button: "URL",
    component_select_menu: "ID",
    component_entity_select_menu: "ID",
    select_option: "VALUE",
    show_modal: "ID",
    modal_text_input: "ID",
    message_attachment: "FILENAME",
    execute_webhook: "AVATAR_URL",
    create_automod_rule: "KEYWORDS",
    create_guild_sticker: "FILE_BASE64",
    create_guild_emoji: "IMAGE",
    update_guild: "ICON",
  },
};

/** The fields that hold the address of an image a message shows. */
const IMAGE_FIELDS: ReadonlySet<string> = new Set([
  "embed_author.ICON_URL",
  "embed_footer.ICON_URL",
  "embed_image.URL",
  "embed_thumbnail.URL",
  "layout_image.URL",
]);

export function isImageField(blockType: string, field: string): boolean {
  return IMAGE_FIELDS.has(`${blockType}.${field}`);
}

const USES: ReadonlyMap<string, TextUse> = new Map(
  (Object.keys(NAMED_USES) as Exclude<TextUse, "id">[]).flatMap((use) =>
    Object.entries(NAMED_USES[use]).flatMap(([type, fields]) =>
      fields.split(" ").map((field): [string, TextUse] => [`${type}.${field}`, use]),
    ),
  ),
);

/** What an ID field may hold of what the blocks above created, alone in the field. */
const CREATED_IDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(THREAD|CATEGORY|([A-Z]+_)?CHANNEL)_ID$/, "created.channel.id"],
  [/^ROLE_ID$/, "created.role.id"],
  [/^EVENT_ID$/, "created.event.id"],
  [/^WEBHOOK_ID$/, "created.webhook.id"],
  [/^EMOJI_ID$/, "created.emoji.id"],
  [/^STICKER_ID$/, "created.sticker.id"],
  [/^CODE$/, "created.invite.code"],
];

/** The triggers' own fields name what to wait for: they are read before anything runs. */
const TRIGGER_FIELDS = new Set([
  "reaction_add",
  "reaction_remove",
  "automod_execution",
  "voice_join",
  "voice_leave",
  "voice_move",
  "button_click",
  "select_menu_trigger",
  "modal_submit",
]);

export function createdIdFor(field: string): string | null {
  return CREATED_IDS.find(([pattern]) => pattern.test(field))?.[1] ?? null;
}

/** How the bot reads a field, or null for names, numbers and choices. */
export function textUse(type: string, field: string): TextUse | null {
  const use = USES.get(`${type}.${field}`);
  if (use) {
    return use;
  }
  if (TRIGGER_FIELDS.has(type)) {
    return null;
  }
  if (field === "REASON") {
    return "text";
  }
  return field === "CODE" || field === "REPLY_TO" || /^[A-Z]+(_[A-Z]+)*_ID$/.test(field)
    ? "id"
    : null;
}

/** Whether Discord shows the field with its Markdown formatting. */
export function showsMarkdown(type: string, field: string): boolean {
  return (
    (textUse(type, field) === "message" &&
      (field === "CONTENT" || field === "DESCRIPTION" || type === "embed_field") &&
      field !== "NAME" &&
      type !== "message_attachment" &&
      type !== "layout_image") ||
    (type === "create_forum_post" && field === "CONTENT")
  );
}
