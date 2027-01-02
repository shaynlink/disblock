/** The editor's palette: which blocks each category holds, in which groups, and its colour. */
import type { BlockCategorySlug } from "../data/blockCategories.ts";
import { type Pair } from "../i18n/catalog.ts";

interface PaletteGroup {
  /** A heading inside the category. The first group of a category may go without. */
  name?: Pair;
  blocks: readonly string[];
}

interface PaletteCategory {
  slug: BlockCategorySlug;
  /** Every colour keeps white labels at 4.5:1 or more. */
  colour: string;
  groups: readonly PaletteGroup[];
}

/** The palette's sections, drawn with a gap between them: start, think, know, act, connect. */
export const PALETTE: readonly (readonly PaletteCategory[])[] = [
  [
    {
      slug: "interactions",
      colour: "#5450d6",
      groups: [
        {
          blocks: ["slash_command", "slash_subcommand", "user_command", "message_command"],
        },
        {
          name: { en: "Options of a command", fr: "Options d'une commande" },
          blocks: ["command_option", "command_option_choice", "autocomplete", "suggest_choices"],
        },
        {
          name: { en: "Buttons, menus and forms", fr: "Boutons, menus et formulaires" },
          blocks: ["button_click", "select_menu_trigger", "modal_submit"],
        },
      ],
    },
    {
      slug: "gateway-events",
      colour: "#7a3fd0",
      groups: [
        {
          name: { en: "Messages", fr: "Messages" },
          blocks: ["message_create", "message_contains", "message_edit", "message_delete"],
        },
        {
          name: { en: "Reactions and polls", fr: "Réactions et sondages" },
          blocks: ["reaction_add", "reaction_remove", "poll_vote_add", "poll_vote_remove"],
        },
        {
          name: { en: "Members", fr: "Membres" },
          blocks: ["member_join", "member_leave", "member_update", "member_ban", "member_unban"],
        },
        {
          name: { en: "Voice", fr: "Vocal" },
          blocks: ["voice_join", "voice_leave", "voice_move", "voice_state_update"],
        },
        {
          name: { en: "Time", fr: "Temps" },
          blocks: ["schedule", "calendar", "at_time"],
        },
        {
          name: { en: "Your own events", fr: "Vos propres événements" },
          blocks: ["rss_item", "custom_event", "webhook_received", "on_error"],
        },
        {
          name: { en: "Channels and threads", fr: "Salons et fils" },
          blocks: [
            "thread_create",
            "channel_create",
            "channel_update",
            "channel_delete",
            "webhooks_update",
            "stage_instance_event",
          ],
        },
        {
          name: { en: "Server", fr: "Serveur" },
          blocks: [
            "role_create",
            "role_update",
            "role_delete",
            "invite_create",
            "invite_delete",
            "guild_scheduled_event",
            "guild_expressions_update",
            "audit_log_entry_create",
            "automod_execution",
          ],
        },
      ],
    },
  ],
  [
    {
      slug: "logic-and-state",
      colour: "#1873b8",
      groups: [
        {
          blocks: [
            "logic_if_only",
            "logic_if",
            "logic_if_elseif",
            "logic_switch_three",
            "logic_ternary",
          ],
        },
        {
          name: { en: "Compare", fr: "Comparer" },
          blocks: [
            "logic_compare",
            "logic_between",
            "logic_operation",
            "logic_not",
            "logic_xor",
            "logic_boolean",
          ],
        },
        {
          name: { en: "Check a value", fr: "Vérifier une valeur" },
          blocks: [
            "logic_is_empty",
            "logic_is_defined",
            "logic_number_test",
            "logic_same_type",
            "logic_is_discord_id",
            "logic_is_email",
            "logic_is_url",
            "value_parse_boolean",
          ],
        },
      ],
    },
    {
      slug: "flow",
      colour: "#b45309",
      groups: [
        {
          blocks: ["flow_wait", "flow_wait_until", "flow_stop", "flow_parallel"],
        },
        {
          name: { en: "Loops", fr: "Boucles" },
          blocks: [
            "flow_repeat",
            "flow_while",
            "flow_for_each_value",
            "flow_for_each",
            "flow_break",
            "flow_continue",
          ],
        },
        {
          name: { en: "Limits", fr: "Limites" },
          blocks: ["flow_cooldown", "flow_throttle", "flow_debounce"],
        },
        {
          name: { en: "Errors", fr: "Erreurs" },
          blocks: [
            "flow_try_catch",
            "flow_retry",
            "flow_action_timeout",
            "flow_assert",
            "flow_throw",
          ],
        },
      ],
    },
    {
      slug: "functions",
      colour: "#be3a6b",
      groups: [
        {
          blocks: ["subflow_def", "subflow_call", "flow_return"],
        },
        {
          name: { en: "Custom events", fr: "Événements personnalisés" },
          blocks: ["emit_custom_event", "value_custom_event_payload"],
        },
        {
          name: { en: "Scheduled tasks", fr: "Tâches programmées" },
          blocks: ["flow_schedule_task", "value_created_task_id", "flow_cancel_task"],
        },
      ],
    },
  ],
  [
    {
      slug: "variables",
      colour: "#8b45c7",
      groups: [
        {
          blocks: [
            "variable_set",
            "variable_change",
            "variable_get",
            "variable_default",
            "logic_var_exists",
            "variable_delete",
            "variable_set_ttl",
          ],
        },
        {
          name: { en: "Lists and objects", fr: "Listes et objets" },
          blocks: ["variable_list_append", "variable_list_remove", "variable_object_set"],
        },
        {
          name: { en: "Scores", fr: "Scores" },
          blocks: ["score_change", "score_set", "score_get", "scoreboard"],
        },
        {
          name: { en: "Names built by the bot", fr: "Noms construits par le bot" },
          blocks: ["stored_variable_set", "stored_variable", "variable_keys"],
        },
        {
          name: { en: "Several runs at once", fr: "Plusieurs exécutions à la fois" },
          blocks: [
            "storage_transaction",
            "variable_compare_and_set",
            "mutex_acquire",
            "mutex_release",
          ],
        },
      ],
    },
    {
      slug: "context",
      colour: "#0b76a8",
      groups: [
        {
          name: { en: "What the member sent", fr: "Ce que le membre a envoyé" },
          blocks: ["value_option", "value_selected", "value_modal_field", "value_target"],
        },
        {
          name: { en: "Who, where and what", fr: "Qui, où et quoi" },
          blocks: [
            "value_current_context",
            "value_message_attachment_urls",
            "value_message_embeds",
            "logic_current_channel_is_nsfw",
          ],
        },
        {
          name: { en: "The member", fr: "Le membre" },
          blocks: [
            "has_role",
            "logic_has_any_role",
            "logic_has_all_roles",
            "value_member_roles",
            "has_permission",
            "logic_member_is_timed_out",
            "logic_current_user_is_bot",
            "value_user_account_age",
            "value_member_join_age",
          ],
        },
        {
          name: { en: "Look up on Discord", fr: "Chercher sur Discord" },
          blocks: ["flow_discord_read", "value_discord_mention", "value_message_link"],
        },
      ],
    },
    {
      slug: "text",
      colour: "#0c7a86",
      groups: [
        {
          blocks: [
            "value_text",
            "value_concat",
            "value_coalesce",
            "value_text_op",
            "value_length_of",
          ],
        },
        {
          name: { en: "Change a text", fr: "Modifier un texte" },
          blocks: [
            "value_text_replace",
            "value_text_replace_first",
            "value_text_replace_many",
            "value_text_truncate",
            "value_text_pad",
            "value_text_repeat",
            "value_text_case",
            "value_slug",
            "value_remove_accents",
          ],
        },
        {
          name: { en: "Find in a text", fr: "Chercher dans un texte" },
          blocks: [
            "value_text_substring",
            "value_text_char_at",
            "value_text_index_of",
            "value_text_between",
          ],
        },
        {
          name: { en: "Web addresses", fr: "Adresses web" },
          blocks: ["value_url_part", "value_url_parameter"],
        },
        {
          name: { en: "HTML and Markdown", fr: "HTML et Markdown" },
          blocks: [
            "value_html_to_markdown",
            "value_markdown_to_html",
            "value_strip_html",
            "value_decode_html",
            "value_escape_html",
          ],
        },
        {
          name: { en: "Encode and decode", fr: "Encoder et décoder" },
          blocks: ["value_text_encode", "value_text_decode"],
        },
        {
          name: { en: "Hash and sign", fr: "Empreintes et signatures" },
          blocks: ["value_text_hash", "value_text_hmac"],
        },
        {
          name: { en: "Regular expressions", fr: "Expressions régulières" },
          blocks: [
            "logic_regex_matches",
            "value_regex_find_first",
            "value_regex_find_all",
            "value_regex_replace",
            "value_regex_named_group",
            "logic_regex_is_valid",
          ],
        },
        {
          name: { en: "Other", fr: "Autres" },
          blocks: ["value_generate_uuid"],
        },
      ],
    },
    {
      slug: "numbers",
      colour: "#3f7d20",
      groups: [
        {
          blocks: [
            "value_number",
            "value_math",
            "value_random",
            "value_number_unary",
            "value_number_binary",
            "value_clamp",
            "value_map_range",
          ],
        },
        {
          name: { en: "Decimals", fr: "Décimaux" },
          blocks: ["value_decimal", "value_random_decimal"],
        },
        {
          name: { en: "Between text and number", fr: "Entre texte et nombre" },
          blocks: ["value_parse_number", "value_format_number", "value_number_base"],
        },
      ],
    },
    {
      slug: "lists",
      colour: "#b4470f",
      groups: [
        {
          blocks: [
            "value_list_of",
            "value_empty_list",
            "value_list_append_native",
            "value_list_concat",
          ],
        },
        {
          name: { en: "Read a list", fr: "Lire une liste" },
          blocks: [
            "value_list_first",
            "value_list_last",
            "value_list_length_native",
            "logic_list_contains_value",
            "value_list_index_of",
            "value_list_count_value",
            "value_random_choice_weighted",
          ],
        },
        {
          name: { en: "Change a list", fr: "Modifier une liste" },
          blocks: [
            "value_list_set",
            "value_list_remove_value",
            "value_list_remove_at",
            "value_list_slice",
            "value_list_sort",
            "value_list_reverse",
            "value_list_shuffle",
            "value_list_unique",
            "value_list_filter_empty",
          ],
        },
        {
          name: { en: "Between text and list", fr: "Entre texte et liste" },
          blocks: ["value_list_split", "value_list_join", "value_csv_parse", "value_csv_stringify"],
        },
        {
          name: { en: "Text used as a list", fr: "Texte utilisé comme liste" },
          blocks: [
            "value_random_choice",
            "value_list_get",
            "value_list_length",
            "logic_list_contains",
            "value_list_append",
            "value_list_remove",
          ],
        },
      ],
    },
    {
      slug: "objects",
      colour: "#8a5a2b",
      groups: [
        {
          blocks: [
            "value_object_of",
            "value_empty_object",
            "value_object_create",
            "value_object_get",
            "value_object_set",
            "value_object_remove",
            "value_object_merge",
            "logic_object_has_key",
          ],
        },
        {
          name: { en: "Lists from an object", fr: "Listes tirées d'un objet" },
          blocks: ["value_object_keys", "value_object_values", "value_object_entries"],
        },
        {
          name: { en: "XML", fr: "XML" },
          blocks: ["value_xml_parse", "value_xml_stringify"],
        },
        {
          name: { en: "JSON", fr: "JSON" },
          blocks: ["value_json_parse", "value_json_path", "value_json_stringify"],
        },
        {
          name: { en: "Other", fr: "Autres" },
          blocks: ["value_null", "value_type_of"],
        },
      ],
    },
    {
      slug: "dates",
      colour: "#3f5fd8",
      groups: [
        {
          blocks: [
            "value_date_now",
            "value_date_add",
            "value_date_difference",
            "value_discord_timestamp",
            "value_discord_timestamp_at",
          ],
        },
        {
          name: { en: "Build a date", fr: "Construire une date" },
          blocks: [
            "value_date_from_parts_timezone",
            "value_date_from_parts",
            "value_date_parse_iso",
            "value_date_boundary_timezone",
            "value_date_boundary",
          ],
        },
        {
          name: { en: "Read or write a date", fr: "Lire ou écrire une date" },
          blocks: [
            "value_date_part_timezone",
            "value_date_part",
            "value_date_format_timezone",
            "value_date_format_offset",
            "value_date_format",
          ],
        },
      ],
    },
  ],
  [
    {
      slug: "messages",
      colour: "#1b7f45",
      groups: [
        {
          name: { en: "Reply", fr: "Répondre" },
          blocks: [
            "reply",
            "reply_rich",
            "defer_interaction",
            "followup_interaction",
            "update_message",
            "edit_original_interaction_response",
            "delete_original_interaction_response",
          ],
        },
        {
          name: { en: "Questions and lists", fr: "Questions et listes" },
          blocks: ["ask_confirmation", "show_pages"],
        },
        {
          name: { en: "Send", fr: "Envoyer" },
          blocks: [
            "send_message",
            "send_rich_message",
            "send_temporary_message",
            "direct_message_member",
            "transfer_message",
            "trigger_typing",
          ],
        },
        {
          name: { en: "Polls and files", fr: "Sondages et fichiers" },
          blocks: [
            "message_poll",
            "poll_answer",
            "end_poll",
            "message_attachment",
            "message_canvas",
          ],
        },
        {
          name: { en: "Reactions", fr: "Réactions" },
          blocks: ["react", "clear_reactions", "remove_user_reaction"],
        },
        {
          name: { en: "Existing messages", fr: "Messages existants" },
          blocks: [
            "edit_message",
            "delete_message_by_id",
            "delete_triggering_message",
            "pin_message",
            "unpin_message",
            "publish_message",
          ],
        },
      ],
    },
    {
      slug: "embeds",
      colour: "#2b63d9",
      groups: [
        {
          blocks: [
            "embed",
            "embed_field",
            "embed_image",
            "embed_thumbnail",
            "embed_author",
            "embed_footer",
            "embed_url",
          ],
        },
      ],
    },
    {
      slug: "components",
      colour: "#c25412",
      groups: [
        {
          name: { en: "Buttons", fr: "Boutons" },
          blocks: ["component_button", "component_link_button", "component_new_row"],
        },
        {
          name: { en: "Menus", fr: "Menus" },
          blocks: ["component_select_menu", "select_option", "component_entity_select_menu"],
        },
        {
          name: { en: "Layout", fr: "Mise en page" },
          blocks: [
            "layout_text",
            "layout_section",
            "layout_image",
            "layout_gallery",
            "layout_separator",
            "layout_container",
          ],
        },
        {
          name: { en: "Forms", fr: "Formulaires" },
          blocks: ["show_modal", "modal_text_input"],
        },
      ],
    },
    {
      slug: "channels-and-threads",
      colour: "#0f7f78",
      groups: [
        {
          name: { en: "Channels", fr: "Salons" },
          blocks: [
            "create_channel",
            "create_temporary_voice",
            "update_channel",
            "delete_channel",
            "set_channel_permission",
          ],
        },
        {
          name: { en: "Threads", fr: "Fils" },
          blocks: [
            "create_thread_from_message",
            "create_thread",
            "create_forum_post",
            "update_thread",
            "join_thread",
            "add_thread_member",
            "remove_thread_member",
          ],
        },
      ],
    },
    {
      slug: "guild-and-members",
      colour: "#9a6100",
      groups: [
        {
          name: { en: "Roles", fr: "Rôles" },
          blocks: [
            "add_role",
            "remove_role",
            "set_member_role",
            "create_role",
            "update_role",
            "set_role_position",
            "delete_role",
          ],
        },
        {
          name: { en: "Emojis and stickers", fr: "Emojis et autocollants" },
          blocks: [
            "create_guild_emoji",
            "update_guild_emoji",
            "delete_guild_emoji",
            "create_guild_sticker",
            "update_guild_sticker",
            "delete_guild_sticker",
          ],
        },
        {
          name: { en: "Server settings", fr: "Réglages du serveur" },
          blocks: [
            "update_guild",
            "update_guild_system_channel",
            "update_guild_rules_channel",
            "update_guild_public_updates_channel",
            "update_guild_widget",
          ],
        },
      ],
    },
    {
      slug: "moderation",
      colour: "#cc3333",
      groups: [
        {
          name: { en: "Members", fr: "Membres" },
          blocks: [
            "timeout_member",
            "remove_timeout",
            "kick_member",
            "ban_member",
            "unban_user",
            "set_nickname",
            "moderate_voice",
          ],
        },
        {
          name: { en: "Warnings", fr: "Avertissements" },
          blocks: [
            "warn_member",
            "warning_count",
            "warning_list",
            "remove_warning",
            "clear_warnings",
          ],
        },
        {
          name: { en: "Messages", fr: "Messages" },
          blocks: ["bulk_delete_messages"],
        },
        {
          name: { en: "AutoMod", fr: "AutoMod" },
          blocks: ["create_automod_rule", "update_automod_rule", "delete_automod_rule"],
        },
      ],
    },
    {
      slug: "webhooks-and-events",
      colour: "#2f7a5f",
      groups: [
        {
          name: { en: "Invites", fr: "Invitations" },
          blocks: ["create_invite", "delete_invite"],
        },
        {
          name: { en: "Scheduled events", fr: "Événements programmés" },
          blocks: ["create_scheduled_event", "update_scheduled_event", "delete_scheduled_event"],
        },
        {
          name: { en: "Stages", fr: "Conférences" },
          blocks: ["create_stage_instance", "update_stage_instance", "delete_stage_instance"],
        },
        {
          name: { en: "Discord webhooks", fr: "Webhooks Discord" },
          blocks: ["execute_webhook", "create_webhook", "update_webhook", "delete_webhook"],
        },
      ],
    },
  ],
  [
    {
      slug: "network",
      colour: "#475569",
      groups: [
        {
          name: { en: "Call a service", fr: "Appeler un service" },
          blocks: ["flow_http_request", "flow_http_json_request"],
        },
        {
          name: { en: "RSS, Atom and WebSub", fr: "RSS, Atom et WebSub" },
          blocks: [
            "rss_read",
            "rss_subscription",
            "value_rss_field",
            "value_rss_parse",
            "websub_publish",
          ],
        },
        {
          name: { en: "Received webhook", fr: "Webhook reçu" },
          blocks: [
            "value_webhook_payload",
            "value_webhook_header",
            "flow_webhook_response",
            "flow_webhook_json_response",
          ],
        },
      ],
    },
    {
      slug: "organisation",
      colour: "#5c6570",
      groups: [
        {
          blocks: ["editor_comment", "editor_region"],
        },
        {
          name: { en: "Follow your bot", fr: "Suivre votre bot" },
          blocks: [
            "flow_debug_log",
            "flow_notify_owner",
            "flow_increment_metric",
            "flow_measure_duration",
            "flow_trace_branch",
            "flow_sample",
          ],
        },
      ],
    },
  ],
];

export interface BlockPlace {
  category: BlockCategorySlug;
  colour: string;
}

/** Where each block sits in the palette. */
export const BLOCK_PLACES: ReadonlyMap<string, BlockPlace> = new Map(
  PALETTE.flat().flatMap(({ slug, colour, groups }) =>
    groups.flatMap(({ blocks }) =>
      blocks.map((type) => [type, { category: slug, colour }] as const),
    ),
  ),
);
