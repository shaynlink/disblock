import type { ProgramCanvas } from "./canvas/canvas.ts";

export interface Subflow {
  name: string;
  parameters?: string[];
  actions: Statement[];
}

/** Mirrors `disblock_program::Program`, the JSON the server validates. */
export interface Program {
  handlers: Handler[];
  subflows?: Subflow[];
  canvases?: ProgramCanvas[];
}

export interface Handler {
  trigger: Trigger;
  actions: Statement[];
}

export type Weekday =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

/** The days a calendar trigger runs on. */
/** What each item of a list of warnings is: a line ready to show, or its details. */
export type WarningFormat = "lines" | "details";

export type CalendarRepeat =
  | { type: "daily" }
  | { type: "weekly"; days: Weekday[] }
  | { type: "monthly"; day: number };

export type ScheduleUnit = "minutes" | "hours" | "days";

export type ScheduledEventKind = "create" | "update" | "delete" | "user_add" | "user_remove";

export type StageEventKind = "create" | "update" | "delete";

export type ExpressionEventKind = "emojis" | "stickers";

export type WebhookSignatureAlgorithm =
  | "none"
  | "hmac_sha256_hex"
  | "hmac_sha256_base64"
  | "hmac_sha256_timestamp";

export type CommandPermission =
  | "everyone"
  | "manage_messages"
  | "kick_members"
  | "ban_members"
  | "moderate_members"
  | "manage_channels"
  | "manage_roles"
  | "manage_guild"
  | "administrator";

/** Discord's global interaction surfaces. */
export type CommandContext = "guild" | "bot_dm" | "private_channel";
/** Discord installation contexts for a global command. */
export type CommandIntegrationType = "guild_install" | "user_install";

/** Translated text by Discord locale. */
export type Localizations = Record<string, string>;

type CommandTrigger = {
  default_permission?: CommandPermission;
  contexts?: CommandContext[];
  integration_types?: CommandIntegrationType[];
  nsfw?: boolean;
  name_localizations?: Localizations;
  description_localizations?: Localizations;
};

export type Trigger =
  | (CommandTrigger & {
      type: "slash_command";
      name: string;
      description: string;
      options: CommandOption[];
    })
  | (Omit<CommandTrigger, "default_permission"> & {
      type: "slash_subcommand";
      command: string;
      command_localizations?: Localizations;
      group?: string;
      group_localizations?: Localizations;
      subcommand: string;
      description: string;
      options: CommandOption[];
    })
  | {
      type: "autocomplete";
      command: string;
      group?: string;
      subcommand?: string;
      option: string;
    }
  | (CommandTrigger & { type: "user_command"; name: string })
  | (CommandTrigger & { type: "message_command"; name: string })
  | { type: "modal_submit"; id: string }
  | { type: "member_join" }
  | { type: "member_leave" }
  | { type: "member_update" }
  | { type: "member_ban" }
  | { type: "member_unban" }
  | { type: "message_contains"; pattern: string; case_sensitive: boolean }
  | { type: "message_create" }
  | { type: "message_edit" }
  | { type: "message_delete" }
  | { type: "reaction_add"; emoji?: string; message_id?: string }
  | { type: "reaction_remove"; emoji?: string; message_id?: string }
  | { type: "thread_create" }
  | { type: "channel_create" }
  | { type: "channel_update" }
  | { type: "channel_delete" }
  | { type: "role_create" }
  | { type: "role_update" }
  | { type: "role_delete" }
  | { type: "invite_create" }
  | { type: "invite_delete" }
  | { type: "guild_scheduled_event"; kind: ScheduledEventKind }
  | { type: "audit_log_entry_create" }
  | { type: "stage_instance_event"; kind: StageEventKind }
  | { type: "webhooks_update" }
  | { type: "guild_expressions_update"; kind: ExpressionEventKind }
  | { type: "automod_execution"; rule_id?: string }
  | { type: "poll_vote_add" }
  | { type: "poll_vote_remove" }
  | { type: "voice_state_update" }
  | { type: "voice_join"; channel_id?: string }
  | { type: "voice_leave"; channel_id?: string }
  | { type: "voice_move"; channel_id?: string }
  | { type: "button_click"; id: string }
  | { type: "select_menu"; id: string }
  | { type: "schedule"; interval: number; unit: ScheduleUnit }
  | { type: "at_time"; timestamp: number }
  | {
      type: "calendar";
      hour: number;
      minute: number;
      timezone: string;
      repeat: CalendarRepeat;
    }
  | { type: "rss_item"; url: string; websub: boolean }
  | { type: "custom_event"; name: string }
  | { type: "on_error" }
  | {
      type: "webhook_received";
      name: string;
      signature_algorithm?: WebhookSignatureAlgorithm;
      signature_header?: string;
      timestamp_header?: string;
    };

export type OptionKind =
  | "string"
  | "integer"
  | "number"
  | "boolean"
  | "user"
  | "channel"
  | "role"
  | "mentionable"
  | "attachment";

export interface CommandOptionChoice {
  name: string;
  value: string;
  name_localizations?: Localizations;
}

export interface CommandOption {
  name: string;
  description: string;
  kind: OptionKind;
  required: boolean;
  choices?: CommandOptionChoice[];
  autocomplete?: string[];
  min_value?: string;
  max_value?: string;
  min_length?: string;
  max_length?: string;
  channel_types?: ChannelFilter[];
  file_types?: string[];
  name_localizations?: Localizations;
  description_localizations?: Localizations;
}

/** Where a variable lives: this run only or a durable Discord context. */
export type Scope =
  | "local"
  | "bot"
  | "guild"
  | "channel"
  | "member"
  | "user"
  | "message"
  | "server";
export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";
export type HttpAuth = { type: "bearer"; token: string } | { type: "basic"; credentials: string };
export type HttpRetryPolicy = { attempts: number; backoff_seconds: number };
export type HttpPagination = {
  page_parameter: string;
  start_page?: number;
  max_pages: number;
  stop_on_empty?: boolean;
};

export type MathOp = "add" | "subtract" | "multiply" | "divide" | "modulo";

export type NumberUnaryOp = "abs" | "round" | "floor" | "ceil" | "sqrt" | "log";
export type NumberBinaryOp = "power" | "min" | "max" | "percentage" | "percent_of";

export type CompareOp =
  | "equal"
  | "not_equal"
  | "less"
  | "less_or_equal"
  | "greater"
  | "greater_or_equal"
  | "contains"
  | "starts_with"
  | "ends_with";

export type TextTransformOp =
  | "length"
  | "uppercase"
  | "lowercase"
  | "trim"
  | "capitalize"
  | "title_case"
  | "reverse"
  | "url_encode"
  | "url_decode"
  | "base64_encode"
  | "base64_decode"
  | "sha256"
  | "escape_markdown"
  | "escape_mentions"
  | "strip_mentions"
  | "strip_markdown"
  | "sanitize_text"
  | "truncate_discord_message"
  | "html_to_markdown"
  | "markdown_to_html"
  | "strip_html"
  | "decode_html"
  | "escape_html"
  | "slug"
  | "remove_accents"
  | "camel_case"
  | "snake_case"
  | "kebab_case";

export type HashAlgorithm = "md5" | "sha1" | "sha256" | "sha512" | "crc32";
export type HmacAlgorithm = "sha256" | "sha512";
/** How the bytes of a signature are written. */
export type SignatureEncoding = "hex" | "base64";
export type UrlPart = "domain" | "path" | "last_segment";

/** How the bytes of a text are written as digits or letters. */
export type TextBase =
  | "base2"
  | "base8"
  | "base10"
  | "base16"
  | "base32"
  | "base58"
  | "base64"
  | "base64_url";

export type TimestampStyle =
  | "relative"
  | "short_time"
  | "long_time"
  | "short_date"
  | "long_date"
  | "short_date_time"
  | "long_date_time";

export type DateUnit = "seconds" | "minutes" | "hours" | "days";
export type DatePart = "day" | "month" | "year" | "hour" | "minute" | "weekday";
export type DateFormat = "iso" | "date" | "time" | "date_time";

export type TargetField = "id" | "mention" | "name" | "content" | "author_id" | "author_mention";
export type MentionKind = "user" | "channel" | "role";

export interface EmbedAuthor {
  name: string;
  url?: string;
  icon_url?: string;
}

export interface EmbedFooter {
  text: string;
  icon_url?: string;
}

export interface EmbedField {
  name: string;
  value: string;
  inline: boolean;
}

export interface Embed {
  title?: string;
  url?: string;
  description?: string;
  color?: string;
  author?: EmbedAuthor;
  footer?: EmbedFooter;
  thumbnail_url?: string;
  image_url?: string;
  fields: EmbedField[];
  timestamp: boolean;
}

export type ButtonStyle = "primary" | "secondary" | "success" | "danger";

export type ButtonSpec =
  | {
      type: "action";
      id: string;
      label?: string;
      emoji?: string;
      style: ButtonStyle;
      disabled: boolean;
    }
  | {
      type: "link";
      url: string;
      label?: string;
      emoji?: string;
      disabled: boolean;
    };

export interface SelectOption {
  label: string;
  value: string;
  description?: string;
  emoji?: string;
  default: boolean;
}

export type EntitySelectKind = "user" | "role" | "mentionable" | "channel";

export type ChannelFilter =
  | "text"
  | "voice"
  | "announcement"
  | "forum"
  | "stage"
  | "category"
  | "media";

/** A row of buttons or a menu, which any message can have below its text. */
export type ActionRowSpec =
  | { type: "buttons"; buttons: ButtonSpec[] }
  | {
      type: "select_menu";
      id: string;
      placeholder?: string;
      min_values?: number;
      max_values?: number;
      disabled: boolean;
      options: SelectOption[];
    }
  | {
      type: "entity_select_menu";
      id: string;
      kind: EntitySelectKind;
      placeholder?: string;
      min_values?: number;
      max_values?: number;
      disabled: boolean;
      channel_types?: ChannelFilter[];
    };

/** An image by its address. Left out of the message when its variables are empty. */
export interface ImageSpec {
  url: string;
  description?: string;
  spoiler: boolean;
}

export type SectionAccessory =
  | { type: "image"; image: ImageSpec }
  | { type: "button"; button: ButtonSpec };

/** A component that turns its whole message into a layout. */
export type LayoutComponent =
  | { type: "text"; content: string }
  | { type: "section"; content: string; accessory: SectionAccessory }
  | { type: "gallery"; images: ImageSpec[] }
  | { type: "separator"; line: boolean; large: boolean }
  | { type: "container"; color?: string; spoiler: boolean; components: ComponentRow[] };

export type ComponentRow = ActionRowSpec | LayoutComponent;

export type TextInputStyle = "short" | "paragraph";

export interface ModalInputSpec {
  id: string;
  label: string;
  style: TextInputStyle;
  placeholder?: string;
  required: boolean;
  min_length?: number;
  max_length?: number;
  value?: string;
}

export interface PollAnswerSpec {
  text: string;
  emoji?: string;
}

export interface PollSpec {
  question: string;
  answers: PollAnswerSpec[];
  duration_hours: number;
  allow_multiselect: boolean;
}

export interface AttachmentSpec {
  filename: string;
  /** The text of the file. Empty when the file is a canvas. */
  content: string;
  canvas?: CanvasUse;
}

/** A canvas drawn for one message, with the values of that message. */
export interface CanvasUse {
  id: string;
  /** By argument name. A missing one takes its default value. */
  args: Record<string, Expr>;
  in_embed: boolean;
}

export type GuildChannelKind = "text" | "voice" | "announcement" | "forum" | "category";

export type PermissionTargetKind = "role" | "member";

export type ChannelPermissionPreset =
  | "allow_view_send"
  | "deny_view"
  | "deny_send"
  | "allow_voice"
  | "deny_voice"
  | "reset";

export type VoiceModAction = "mute" | "unmute" | "deafen" | "undeafen" | "disconnect" | "move";

export type RoleChangeAction = "add" | "remove";

export type Statement =
  | {
      type: "reply";
      content: string;
      ephemeral: boolean;
      embeds?: Embed[];
      components?: ComponentRow[];
      poll?: PollSpec;
      attachments?: AttachmentSpec[];
    }
  | { type: "defer_interaction"; ephemeral: boolean }
  | {
      type: "followup_interaction";
      content: string;
      ephemeral: boolean;
      embeds?: Embed[];
      components?: ComponentRow[];
      poll?: PollSpec;
      attachments?: AttachmentSpec[];
    }
  | {
      type: "send_message";
      channel_id: string;
      content: string;
      embeds?: Embed[];
      components?: ComponentRow[];
      poll?: PollSpec;
      attachments?: AttachmentSpec[];
      reply_to_message_id?: string;
    }
  | {
      type: "send_temporary_message";
      channel_id: string;
      content: string;
      delete_after_seconds: number;
    }
  | {
      type: "transfer_message";
      kind: MessageTransferKind;
      source_channel_id: string;
      message_id: string;
      destination_channel_id: string;
    }
  | {
      type: "update_message";
      content: string;
      embeds?: Embed[];
      components?: ComponentRow[];
    }
  | {
      type: "edit_original_interaction_response";
      content: string;
      embeds?: Embed[];
      components?: ComponentRow[];
    }
  | { type: "delete_original_interaction_response" }
  | {
      type: "show_modal";
      id: string;
      title: string;
      inputs: ModalInputSpec[];
    }
  | {
      type: "create_thread_from_message";
      name: string;
      auto_archive_minutes?: number;
    }
  | {
      type: "create_thread";
      channel_id: string;
      name: string;
      private: boolean;
      auto_archive_minutes?: number;
    }
  | {
      type: "create_forum_post";
      channel_id: string;
      title: string;
      content: string;
      embeds?: Embed[];
    }
  | { type: "join_thread"; thread_id: string }
  | {
      type: "create_channel";
      name: string;
      kind: GuildChannelKind;
      category_id?: string;
      topic?: string;
      slowmode_seconds?: number;
    }
  | {
      type: "create_temporary_voice";
      name: string;
      category_id?: string;
      user_limit?: number;
    }
  | {
      type: "delete_channel";
      channel_id: string;
      reason?: string;
    }
  | {
      type: "set_channel_permission";
      channel_id: string;
      target_kind: PermissionTargetKind;
      target_id: string;
      preset: ChannelPermissionPreset;
    }
  | {
      type: "update_thread";
      thread_id: string;
      name?: string;
      archived?: boolean;
      locked?: boolean;
    }
  | { type: "add_thread_member"; thread_id: string; member_id: string }
  | { type: "remove_thread_member"; thread_id: string; member_id: string }
  | { type: "pin_message"; channel_id: string; message_id: string }
  | { type: "unpin_message"; channel_id: string; message_id: string }
  | { type: "publish_message"; channel_id: string; message_id: string }
  | { type: "bulk_delete_messages"; channel_id: string; count: number }
  | { type: "add_role"; role_id: string }
  | { type: "remove_role"; role_id: string }
  | { type: "timeout"; member_id: string; seconds: number; reason: string }
  | { type: "kick"; member_id: string; reason: string }
  | { type: "ban"; member_id: string; reason: string }
  | { type: "unban"; user_id: string; reason?: string }
  | { type: "remove_timeout"; member_id: string; reason?: string }
  | { type: "warn_member"; member_id: string; reason: string }
  | { type: "remove_warning"; member_id: string; number: Expr }
  | { type: "clear_warnings"; member_id: string }
  | { type: "set_nickname"; member_id: string; nickname?: string; reason?: string }
  | {
      type: "moderate_voice";
      member_id: string;
      action: VoiceModAction;
      channel_id?: string;
      reason?: string;
    }
  | {
      type: "set_member_role";
      action: RoleChangeAction;
      member_id: string;
      role_id: string;
      reason?: string;
    }
  | {
      type: "create_role";
      name: string;
      color?: string;
      hoist?: boolean;
      mentionable?: boolean;
      reason?: string;
    }
  | {
      type: "update_role";
      role_id: string;
      name: string;
      color?: string;
      hoist?: boolean;
      mentionable?: boolean;
      reason?: string;
    }
  | { type: "set_role_position"; role_id: string; position: number; reason?: string }
  | { type: "update_guild"; name?: string; icon?: string; reason?: string }
  | {
      type: "update_guild_widget";
      enabled: boolean;
      channel_id?: string;
      clear_channel?: boolean;
      reason?: string;
    }
  | {
      type: "update_guild_rules_channel";
      channel_id?: string;
      clear_channel?: boolean;
      reason?: string;
    }
  | {
      type: "update_guild_public_updates_channel";
      channel_id?: string;
      clear_channel?: boolean;
      reason?: string;
    }
  | {
      type: "update_guild_system_channel";
      channel_id?: string;
      clear_channel?: boolean;
      reason?: string;
    }
  | { type: "delete_role"; role_id: string; reason?: string }
  | {
      type: "create_guild_sticker";
      name: string;
      description: string;
      tags: string;
      file_base64: string;
      reason?: string;
    }
  | {
      type: "update_guild_sticker";
      sticker_id: string;
      name: string;
      description: string;
      tags: string;
      reason?: string;
    }
  | { type: "create_guild_emoji"; name: string; image: string; reason?: string }
  | { type: "delete_guild_emoji"; emoji_id: string; reason?: string }
  | { type: "update_guild_emoji"; emoji_id: string; name: string; reason?: string }
  | { type: "delete_guild_sticker"; sticker_id: string; reason?: string }
  | {
      type: "create_automod_rule";
      name: string;
      keywords: string;
      custom_message?: string;
      alert_channel_id?: string;
      reason?: string;
    }
  | {
      type: "update_automod_rule";
      rule_id: string;
      name: string;
      enabled: boolean;
      reason?: string;
    }
  | { type: "delete_automod_rule"; rule_id: string; reason?: string }
  | { type: "delete_message" }
  | {
      type: "delete_message_by_id";
      channel_id: string;
      message_id: string;
      reason?: string;
    }
  | {
      type: "edit_message";
      channel_id: string;
      message_id: string;
      content: string;
      embeds?: Embed[];
      components?: ComponentRow[];
    }
  | {
      type: "clear_reactions";
      channel_id: string;
      message_id: string;
      emoji?: string;
    }
  | {
      type: "remove_user_reaction";
      channel_id: string;
      message_id: string;
      user_id: string;
      emoji: string;
    }
  | { type: "end_poll"; channel_id: string; message_id: string }
  | {
      type: "create_invite";
      channel_id: string;
      max_age_seconds: number;
      max_uses: number;
      temporary: boolean;
      reason?: string;
    }
  | { type: "delete_invite"; code: string; reason?: string }
  | {
      type: "create_scheduled_event";
      name: string;
      description?: string;
      starts_in_minutes: number;
      starts_at?: string;
      duration_minutes: number;
      location: string;
      reason?: string;
    }
  | {
      type: "update_scheduled_event";
      event_id: string;
      name: string;
      description?: string;
      reason?: string;
    }
  | { type: "delete_scheduled_event"; event_id: string; reason?: string }
  | { type: "create_webhook"; channel_id: string; name: string; reason?: string }
  | {
      type: "update_webhook";
      webhook_id: string;
      name: string;
      channel_id?: string;
      reason?: string;
    }
  | {
      type: "execute_webhook";
      webhook_id: string;
      thread_id?: string;
      username?: string;
      avatar_url?: string;
      content: string;
      embeds: Embed[];
    }
  | { type: "delete_webhook"; webhook_id: string; reason?: string }
  | { type: "create_stage_instance"; channel_id: string; topic: string; reason?: string }
  | { type: "update_stage_instance"; channel_id: string; topic: string; reason?: string }
  | { type: "delete_stage_instance"; channel_id: string; reason?: string }
  | {
      type: "update_channel";
      channel_id: string;
      name?: string;
      topic?: string;
      slowmode_seconds?: number;
      reason?: string;
    }
  | { type: "trigger_typing"; channel_id: string }
  | { type: "direct_message"; member_id: string; content: string }
  | { type: "react"; emoji: string }
  | { type: "debug_log"; message: string }
  | { type: "trace_branch"; label: string }
  | { type: "measure_duration"; label: string; actions: Statement[] }
  | { type: "increment_metric"; name: string; by: Expr }
  | { type: "sample"; rate_percent: number; actions: Statement[] }
  | { type: "notify_owner"; message: string }
  | { type: "if"; condition: Expr; then: Statement[]; else: Statement[] }
  | { type: "assert"; condition: Expr; message: Expr }
  | { type: "throw"; message: Expr }
  | { type: "try_catch"; try: Statement[]; catch: Statement[]; error_var: string }
  | {
      type: "switch";
      value: Expr;
      cases: { value: Expr; then: Statement[] }[];
      default: Statement[];
    }
  | { type: "set_variable"; scope: Scope; name: string; value: Expr }
  | { type: "set_stored_variable"; scope: Scope; name: Expr; value: Expr }
  | { type: "set_variable_ttl"; scope: Scope; name: string; value: Expr; ttl_seconds: Expr }
  | { type: "change_variable"; scope: Scope; name: string; by: Expr }
  | {
      type: "compare_and_set_variable";
      scope: Scope;
      name: string;
      expected: Expr;
      value: Expr;
      result_var: string;
    }
  | { type: "delete_variable"; scope: Scope; name: string }
  | { type: "append_variable_list"; scope: Scope; name: string; item: Expr; unique: boolean }
  | { type: "remove_variable_list"; scope: Scope; name: string; item: Expr }
  | { type: "set_variable_object_field"; scope: Scope; name: string; key: Expr; value: Expr }
  | { type: "transaction"; actions: Statement[] }
  | {
      type: "acquire_mutex";
      scope: Scope;
      name: string;
      ttl_seconds: Expr;
      result_var: string;
    }
  | { type: "release_mutex"; scope: Scope; name: string; token: Expr }
  | { type: "set_score"; scope: Scope; name: string; participant: Expr; score: Expr }
  | { type: "change_score"; scope: Scope; name: string; participant: Expr; by: Expr }
  | {
      type: "schedule_task";
      timestamp: Expr;
      event_name: string;
      payload: Expr;
      result_scope: Scope;
      result_name: string;
    }
  | { type: "cancel_task"; task_id: Expr }
  | { type: "wait"; seconds: number }
  | { type: "wait_until"; timestamp: Expr }
  | { type: "call_subflow"; name: string; arguments?: Expr[] }
  | { type: "rss_subscription"; url: string; enabled: boolean }
  | { type: "rss_read"; url: string; event_name: string }
  | { type: "websub_publish"; hub: string; url: string }
  | { type: "emit_custom_event"; name: string; payload: Expr }
  | { type: "return"; value?: Expr }
  | { type: "stop" }
  | { type: "suggest"; list: Expr; only_matching: boolean }
  | {
      type: "confirm";
      content: string;
      ephemeral: boolean;
      yes_label: string;
      no_label: string;
      style: ButtonStyle;
      then: Statement[];
      else: Statement[];
    }
  | { type: "paginate"; title: string; list: Expr; per_page: number; ephemeral: boolean }
  | { type: "repeat"; count: Expr; index_var?: string; do: Statement[] }
  | { type: "while"; condition: Expr; max_turns: number; do: Statement[] }
  | { type: "for_each"; list: Expr; separator: string; item_var: string; do: Statement[] }
  | {
      type: "for_each_value";
      list: Expr;
      item_var: string;
      index_var?: string;
      do: Statement[];
    }
  | { type: "break" }
  | { type: "continue" }
  | { type: "cooldown"; scope: Scope; key: string; seconds: Expr; on_cooldown: Statement[] }
  | { type: "parallel"; actions: Statement[] }
  | { type: "retry"; attempts: number; backoff_seconds: number; actions: Statement[] }
  | { type: "action_timeout"; seconds: number; actions: Statement[] }
  | {
      type: "debounce";
      scope: Scope;
      key: string;
      seconds: Expr;
      event_name: string;
      payload: Expr;
    }
  | {
      type: "http_request";
      method: HttpMethod;
      url: string;
      query?: string;
      headers?: string;
      auth?: HttpAuth;
      retry?: HttpRetryPolicy;
      timeout_seconds?: number;
      pagination?: HttpPagination;
      body?: string;
      json_body?: Expr;
    }
  | {
      type: "webhook_response";
      status: number;
      headers?: string;
      body?: string;
      json_body?: Expr;
    }
  | {
      type: "discord_read";
      kind: DiscordReadKind;
      identifier?: string;
      auxiliary_id?: string;
      attachment_index?: number;
      limit?: number;
    };

export type DiscordReadKind =
  | "guild"
  | "channel"
  | "member"
  | "user"
  | "role"
  | "message"
  | "attachment"
  | "invite"
  | "emoji"
  | "sticker"
  | "channels"
  | "members"
  | "roles"
  | "messages"
  | "invites"
  | "emojis"
  | "stickers"
  | "find_channel"
  | "find_member"
  | "find_role"
  | "member_count"
  | "online_member_count"
  | "channel_permissions"
  | "role_hierarchy";

export type MessageTransferKind = "quote" | "copy" | "forward";

export type Expr =
  | { type: "null" }
  | { type: "empty_list" }
  | { type: "empty_object" }
  | { type: "text"; value: string }
  | { type: "number"; value: number }
  | { type: "decimal"; value: string }
  | { type: "boolean"; value: boolean }
  | { type: "variable"; scope: Scope; name: string }
  | { type: "variable_default"; scope: Scope; name: string; fallback: Expr }
  | { type: "variable_keys"; scope: Scope; prefix: string }
  | { type: "stored_variable"; scope: Scope; name: Expr }
  | { type: "score"; scope: Scope; name: string; participant: Expr }
  | { type: "scoreboard"; scope: Scope; name: string; limit: number }
  | { type: "warning_count"; member_id: string }
  | { type: "warnings"; member_id: string; format: WarningFormat }
  | { type: "option"; name: string }
  | { type: "selected" }
  | { type: "modal_field"; id: string }
  | { type: "member_roles" }
  | { type: "message_attachment_urls" }
  | { type: "message_embeds" }
  | { type: "target"; field: TargetField }
  | { type: "custom_event_payload"; path: Expr }
  | { type: "created_task_id" }
  | { type: "webhook_payload"; path: Expr }
  | { type: "webhook_header"; name: Expr }
  | { type: "mention"; kind: MentionKind; id: Expr }
  | { type: "message_link"; guild_id: Expr; channel_id: Expr; message_id: Expr }
  | { type: "random"; min: Expr; max: Expr }
  | { type: "generate_uuid" }
  | { type: "math"; op: MathOp; left: Expr; right: Expr }
  | { type: "number_unary"; op: NumberUnaryOp; value: Expr }
  | { type: "number_binary"; op: NumberBinaryOp; left: Expr; right: Expr }
  | { type: "clamp"; value: Expr; min: Expr; max: Expr }
  | {
      type: "map_range";
      value: Expr;
      from_min: Expr;
      from_max: Expr;
      to_min: Expr;
      to_max: Expr;
    }
  | { type: "random_decimal"; min: Expr; max: Expr }
  | { type: "is_even"; value: Expr }
  | { type: "is_odd"; value: Expr }
  | { type: "is_number"; value: Expr }
  | { type: "is_discord_id"; value: Expr }
  | { type: "is_email"; value: Expr }
  | { type: "is_url"; value: Expr }
  | { type: "between"; value: Expr; min: Expr; max: Expr; inclusive: boolean }
  | { type: "compare"; op: CompareOp; left: Expr; right: Expr }
  | { type: "regex_matches"; text: Expr; pattern: Expr }
  | { type: "regex_find_first"; text: Expr; pattern: Expr }
  | { type: "regex_find_all"; text: Expr; pattern: Expr }
  | { type: "regex_replace"; text: Expr; pattern: Expr; replacement: Expr }
  | { type: "regex_named_group"; text: Expr; pattern: Expr; group: Expr }
  | { type: "regex_is_valid"; pattern: Expr }
  | { type: "and"; left: Expr; right: Expr }
  | { type: "or"; left: Expr; right: Expr }
  | { type: "xor"; left: Expr; right: Expr }
  | { type: "not"; value: Expr }
  | { type: "has_role"; role_id: string }
  | { type: "has_any_role"; roles: Expr }
  | { type: "has_all_roles"; roles: Expr }
  | { type: "has_permission"; permission: CommandPermission }
  | { type: "member_is_timed_out" }
  | { type: "user_account_age" }
  | { type: "member_join_age" }
  | { type: "text_op"; op: TextTransformOp; value: Expr }
  | { type: "text_replace"; text: Expr; from: Expr; to: Expr }
  | { type: "text_replace_first"; text: Expr; from: Expr; to: Expr }
  | { type: "text_replace_many"; text: Expr; replacements: { from: Expr; to: Expr }[] }
  | { type: "text_encode"; base: TextBase; value: Expr }
  | { type: "text_decode"; base: TextBase; value: Expr }
  | { type: "text_hash"; algorithm: HashAlgorithm; value: Expr }
  | {
      type: "text_hmac";
      algorithm: HmacAlgorithm;
      encoding: SignatureEncoding;
      value: Expr;
      key: Expr;
    }
  | { type: "text_between"; text: Expr; start: Expr; end: Expr }
  | { type: "url_part"; part: UrlPart; value: Expr }
  | { type: "url_parameter"; value: Expr; name: Expr }
  | { type: "number_base"; value: Expr; from: Expr; to: Expr }
  | { type: "text_substring"; text: Expr; start: Expr; length: Expr }
  | { type: "text_char_at"; text: Expr; index: Expr }
  | { type: "text_index_of"; text: Expr; search: Expr }
  | { type: "text_truncate"; text: Expr; length: Expr; suffix?: string }
  | { type: "text_pad"; text: Expr; length: Expr; fill: Expr; end: boolean }
  | { type: "text_repeat"; text: Expr; count: Expr }
  | { type: "parse_number"; value: Expr; integer: boolean }
  | { type: "format_number"; value: Expr; decimals: Expr }
  | { type: "parse_boolean"; value: Expr }
  | { type: "split_text"; text: Expr; separator: string }
  | { type: "join_list"; list: Expr; separator: string }
  | { type: "csv_parse"; value: Expr }
  | { type: "csv_stringify"; list: Expr }
  | { type: "list_first"; list: Expr }
  | { type: "list_last"; list: Expr }
  | { type: "list_slice"; list: Expr; start: Expr; length: Expr }
  | { type: "list_reverse"; list: Expr }
  | { type: "list_sort"; list: Expr }
  | { type: "list_shuffle"; list: Expr }
  | { type: "list_unique"; list: Expr }
  | { type: "list_filter_empty"; list: Expr }
  | { type: "list_length_native"; list: Expr }
  | { type: "list_contains_value"; list: Expr; item: Expr }
  | { type: "list_count_value"; list: Expr; item: Expr }
  | { type: "list_index_of"; list: Expr; item: Expr }
  | { type: "list_set"; list: Expr; index: Expr; item: Expr }
  | { type: "list_append_native"; list: Expr; item: Expr }
  | { type: "list_concat"; left: Expr; right: Expr }
  | { type: "list_remove_value"; list: Expr; item: Expr }
  | { type: "list_remove_at"; list: Expr; index: Expr }
  | {
      type: "rss_field";
      path: "title" | "link" | "description" | "published" | "author" | "id" | "feed";
    }
  | { type: "rss_parse"; value: Expr }
  | { type: "xml_parse"; value: Expr }
  | { type: "xml_stringify"; value: Expr }
  | { type: "json_parse"; value: Expr }
  | { type: "json_stringify"; value: Expr }
  | { type: "json_path"; value: Expr; path: Expr }
  | { type: "object_create"; key: Expr; value: Expr }
  | { type: "object_get"; object: Expr; key: Expr }
  | { type: "object_has_key"; object: Expr; key: Expr }
  | { type: "object_set"; object: Expr; key: Expr; value: Expr }
  | { type: "object_remove"; object: Expr; key: Expr }
  | { type: "object_keys"; object: Expr }
  | { type: "object_values"; object: Expr }
  | { type: "object_entries"; object: Expr }
  | { type: "object_merge"; left: Expr; right: Expr }
  | { type: "random_choice"; items: string }
  | { type: "random_choice_weighted"; items: Expr; weights: Expr }
  | { type: "discord_timestamp"; offset_seconds: Expr; style: TimestampStyle }
  | { type: "date_now" }
  | { type: "date_parse_iso"; value: Expr }
  | {
      type: "date_from_parts";
      year: Expr;
      month: Expr;
      day: Expr;
      hour: Expr;
      minute: Expr;
      second: Expr;
    }
  | {
      type: "date_from_parts_timezone";
      year: Expr;
      month: Expr;
      day: Expr;
      hour: Expr;
      minute: Expr;
      second: Expr;
      timezone: Expr;
    }
  | { type: "date_add"; timestamp: Expr; amount: Expr; unit: DateUnit }
  | { type: "date_difference"; from: Expr; to: Expr; unit: DateUnit }
  | { type: "date_part"; timestamp: Expr; part: DatePart }
  | { type: "date_part_timezone"; timestamp: Expr; timezone: Expr; part: DatePart }
  | { type: "date_format"; timestamp: Expr; format: DateFormat }
  | { type: "date_format_offset"; timestamp: Expr; offset_minutes: Expr; format: DateFormat }
  | { type: "date_format_timezone"; timestamp: Expr; timezone: Expr; format: DateFormat }
  | { type: "date_boundary"; timestamp: Expr; end: boolean }
  | { type: "date_boundary_timezone"; timestamp: Expr; timezone: Expr; end: boolean }
  | { type: "discord_timestamp_at"; timestamp: Expr; style: TimestampStyle }
  | { type: "ternary"; condition: Expr; when_true: Expr; when_false: Expr }
  | { type: "var_exists"; scope: Scope; name: string }
  | { type: "is_empty"; value: Expr }
  | { type: "is_defined"; value: Expr }
  | { type: "value_type"; value: Expr }
  | { type: "value_length"; value: Expr }
  | { type: "same_type"; left: Expr; right: Expr }
  | { type: "text_concat"; left: Expr; right: Expr }
  | { type: "coalesce"; value: Expr; fallback: Expr }
  | { type: "list_length"; list: Expr; separator: string }
  | { type: "list_get"; list: Expr; separator: string; index: Expr }
  | { type: "list_contains"; list: Expr; separator: string; item: Expr; case_sensitive: boolean }
  | { type: "list_append"; list: Expr; separator: string; item: Expr; unique: boolean }
  | { type: "list_remove"; list: Expr; separator: string; item: Expr; case_sensitive: boolean };

export interface User {
  id: string;
  discord_id: string;
  username: string;
  avatar: string | null;
  /** False while the account is on the waiting list. */
  admitted: boolean;
  /** 1 for the next account let in; null once admitted. */
  waitlist_position: number | null;
  /** Whether the server stores images. */
  cloud: boolean;
}

export type BotStatus = "stopped" | "starting" | "online" | "error";

export type PresenceStatus = "online" | "idle" | "dnd" | "invisible";

export type PresenceActivityType =
  | "none"
  | "playing"
  | "listening"
  | "watching"
  | "competing"
  | "custom";

export interface BotPresence {
  status: PresenceStatus;
  activity_type: PresenceActivityType;
  activity_text: string;
}

export interface Bot {
  id: string;
  application_id: string;
  name: string;
  avatar: string | null;
  enabled: boolean;
  status: BotStatus;
  status_detail: string | null;
  /** `null` when the detail was saved before it had a French version. */
  status_detail_fr: string | null;
  /** Discord refuses the production token: the owner has to replace it. */
  token_rejected: boolean;
  presence: BotPresence;
  created_at: string;
  /** When Discord first reached the bot's Interactions Endpoint URL. */
  interactions_verified_at: string | null;
  /** Set while Disblock keeps the bot from running. */
  suspension: BotSuspension | null;
}

/** Why Disblock stopped a bot: running over its per-minute limit, or an admin. */
export interface BotSuspension {
  reason: "rate_limit" | "admin";
  at: string;
  /** An admin's message to the owner. */
  note: string | null;
}

export interface BotDetail extends Bot {
  workspace: object;
  program_version: number;
  program: Program;
  /** The version a save starts from. */
  latest_version: number | null;
  /** The latest version when it was saved without blocks: `workspace` is older than it. */
  unopened_version: UnopenedVersion | null;
}

export interface UnopenedVersion {
  program: Program;
  /** The environment the editor saves to runs it already. */
  online: boolean;
}

export interface CapabilityRequirement {
  intent?: string;
  permission?: string;
  limit?: string;
}

export interface CapabilityViolation {
  capability_id: string;
  block_id?: string;
  requirement: CapabilityRequirement;
  message: string;
}

export interface BotCapabilities {
  program_version: number;
  registry: unknown;
  intents: BotIntents;
}

export interface BotIntents {
  members: boolean;
  message_content: boolean;
}

export interface BotChannelResource {
  id: string;
  name: string;
  kind: string;
  parent_id: string | null;
}

export interface BotRoleResource {
  id: string;
  name: string;
  color: number;
  managed: boolean;
}

export interface BotMemberResource {
  id: string;
  name: string;
  username: string;
}

export interface BotGuildResources {
  id: string;
  name: string;
  icon: string | null;
  channels: BotChannelResource[];
  roles: BotRoleResource[];
  members: BotMemberResource[];
}

export interface BotResources {
  guilds: BotGuildResources[];
}

/** A Discord server the bot is in, as Discord lists it. */
export interface BotServer {
  id: string;
  name: string;
  icon: string | null;
  members: number | null;
  online: number | null;
  /** The bitfield of what the bot's roles allow it there. */
  permissions: string;
  /** Runs there over the days the page covers. */
  runs: number;
}

export interface BotServerPage {
  servers: BotServer[];
  /** How many days of runs the bot's plan keeps, which `runs` covers. */
  days: number;
  /** What to ask the next page after; `null` on the last one. */
  next: string | null;
}

/** What Discord only tells about one server at a time; `null` for what it refused to. */
export interface BotServerDetails {
  id: string;
  description: string | null;
  owner_id: string;
  owner_name: string | null;
  /** The bot as a member of the server. */
  bot: BotMembership | null;
  preferred_locale: string;
  boosts: number;
  boost_level: number;
  roles: number;
  /** Channels, without the categories. */
  channels: number | null;
  activity: BotServerActivity;
}

export interface BotMembership {
  nickname: string | null;
  joined_at: string | null;
  /** Highest first, without the one everyone has. */
  roles: BotRoleResource[];
}

/** What the bot ran in one server over the `days` its plan keeps. */
export interface BotServerActivity {
  days: number;
  runs: number;
  failed_runs: number;
  avg_duration_ms: number;
  last_run_at: string | null;
  top_triggers: Array<{ trigger: string; runs: number }>;
}

export interface StepRef {
  index: number;
  branch?: "then" | "else";
  /** The case of a switch: its value without a `branch`, its actions with one. */
  case?: number;
}

export type EmbedPartLocation =
  | { type: "title_url" }
  | { type: "author" }
  | { type: "footer" }
  | { type: "thumbnail" }
  | { type: "image" }
  | { type: "field"; index: number };

export interface EmbedLocation {
  index: number;
  part?: EmbedPartLocation;
}

export interface ComponentLocation {
  row: number;
  /** The component inside the container at `row`. */
  child?: number;
  button?: number;
  option?: number;
}

export interface ErrorLocation {
  handler: number;
  subflow?: number;
  /** The canvas at fault, among the program's. */
  canvas?: number;
  option?: number;
  steps?: StepRef[];
  expr?: number[];
  embed?: EmbedLocation;
  component?: ComponentLocation;
}

export interface ExecutionEntry {
  id: number;
  trigger: string;
  success: boolean;
  error: string | null;
  /** `null` when the error was saved before it had a French version. */
  error_fr: string | null;
  duration_ms: number;
  created_at: string;
}

/** The period a bot's figures cover. */
export type AnalyticsRange = "24h" | "7d" | "30d" | "90d";

export interface RunFigures {
  runs: number;
  failed: number;
  /** `null` without a run. */
  p50_ms: number | null;
  p95_ms: number | null;
  p99_ms: number | null;
}

export interface AnalyticsPoint extends RunFigures {
  /** When the step starts. */
  at: string;
}

export interface BotAnalytics {
  step_seconds: number;
  totals: RunFigures;
  /** The period before; `null` when the plan's history does not hold all of it. */
  previous: RunFigures | null;
  series: AnalyticsPoint[];
  triggers: Array<RunFigures & { trigger: string }>;
  errors: Array<{ error: string; error_fr: string | null; count: number; last_seen: string }>;
  /** The slowest kinds of action, over the latest runs. */
  actions: Array<{ kind: string; count: number; failed: number; p95_ms: number }>;
  counters: Array<{ name: string; value: number; updated_at: string }>;
}

/** An action a run did. */
export interface RunStep {
  /** The action's `type` in the program. */
  kind: string;
  /** How many actions hold it. */
  depth?: number;
  /** When it started, from the start of the run. */
  at_ms: number;
  ms: number;
  failed?: boolean;
  /** The line it wrote in the log, or what it called. */
  detail?: string;
}

export interface RunTrace extends ExecutionEntry {
  /** `null` when nothing was traced. */
  steps: RunStep[] | null;
}

export interface RunLogEntry extends ExecutionEntry {
  /** What the run wrote in the log. */
  lines: RunStep[];
}

export interface RunPage<T> {
  items: T[];
  more: boolean;
}

export interface RunFilters {
  status: "all" | "success" | "failed";
  sort: "newest" | "slowest";
  q: string;
}

/** How a bot's environment is doing now. */
export interface BotHealth {
  status: BotStatus;
  status_detail: string | null;
  status_detail_fr: string | null;
  token_rejected: boolean;
  deployed_version: number | null;
  gateway_connections: number;
  gateway_event_at: string | null;
  last_run_at: string | null;
  last_failure_at: string | null;
  hour_runs: number;
  hour_failed: number;
  pending_tasks: number;
}

export interface BotVersionSummary {
  id: number;
  version: number;
  summary: string;
  handler_count: number;
  subflow_count: number;
  /** Not when it was saved through the public API. */
  has_blocks: boolean;
  created_at: string;
}

export interface BotVersionDetail extends BotVersionSummary {
  workspace: object | null;
  program: Program;
}

/** A Discord application and its independently deployed bot version. */
export interface BotEnvironment {
  id: string;
  slug: string;
  application_id: string;
  deployed_version_id: number | null;
  /** The number the owner sees for `deployed_version_id`. */
  deployed_version: number | null;
  status: BotStatus;
  status_detail: string | null;
  /** `null` when the detail was saved before it had a French version. */
  status_detail_fr: string | null;
  /** Discord refuses this environment's token: the owner has to replace it. */
  token_rejected: boolean;
  updated_at: string;
}

/** Immutable result of one deployment attempt. */
export interface BotDeployment {
  id: number;
  /** `null` once history retention pruned the version this deployment shipped. */
  version_id: number | null;
  /** The number the owner sees for `version_id`. */
  version: number | null;
  deployed_by: string | null;
  outcome: string;
  detail: string | null;
  detail_fr: string | null;
  discord_payload: unknown;
  created_at: string;
}

/** A command that Discord reports as registered for an environment. */
export interface EnvironmentCommand {
  discord_command_id: string;
  guild_id: string | null;
  name: string;
  kind: string;
  scope: string;
  command_payload: unknown;
  updated_at: string;
}

/** Where one command of an environment's deployed version is registered. */
export interface CommandTarget {
  kind: string;
  name: string;
  /** Only commands limited to servers and server installations can target servers. */
  targetable: boolean;
  /** Servers the command is registered in; empty when it is global. */
  guild_ids: string[];
}

/** Where a Discord application can be installed. */
export interface Installation {
  guild_install: boolean;
  user_install: boolean;
}

/** What an environment's application accepts, next to what its live commands need. */
export interface EnvironmentInstallation {
  application: Installation;
  required: Installation;
}

export interface CommandTargetInput {
  kind: string;
  name: string;
  guild_ids: string[];
}

/** Where a save or a restore went live: test once the bot has one, production otherwise. */
export type DeployedEnvironment = "production" | "test";

export interface SavedProgram {
  environment: DeployedEnvironment;
  version: number;
}

export interface RestoredProgram {
  workspace: object | null;
  program: Program;
  version: BotVersionSummary;
  environment: DeployedEnvironment;
}

export interface DailyUsagePoint {
  day: string;
  total_runs: number;
  success_runs: number;
  failed_runs: number;
  avg_duration_ms: number;
}

export interface TriggerUsageStat {
  trigger: string;
  total_runs: number;
  failed_runs: number;
  error_rate: number;
  avg_duration_ms: number;
}

export interface BotUsageStats {
  days: number;
  total_runs: number;
  success_runs: number;
  failed_runs: number;
  error_rate: number;
  avg_duration_ms: number;
  daily: DailyUsagePoint[];
  by_trigger: TriggerUsageStat[];
}

export interface BotWebhookSummary {
  name: string;
  /** The endpoint to give the sender, on the webhook origin rather than the app's. */
  url: string;
  signature_algorithm: WebhookSignatureAlgorithm;
  signature_header: string;
  timestamp_header: string;
  has_secret: boolean;
  configured_in_program: boolean;
}

export interface SetWebhookSecretResponse {
  name: string;
  has_secret: boolean;
  secret?: string;
}

/** Metadata only: the secret plaintext is never returned after it is saved. */
export interface BotSecretSummary {
  name: string;
  updated_at: string;
}

/** What a token of the public API may do (`crates/server/src/access.rs`). */
export type ApiScope =
  | "bots:read"
  | "logs:read"
  | "programs:write"
  | "webhooks:manage"
  | "deploy:test"
  | "deploy:production";

export const API_SCOPES: readonly ApiScope[] = [
  "bots:read",
  "logs:read",
  "programs:write",
  "webhooks:manage",
  "deploy:test",
  "deploy:production",
];

/** The permissions and bots given to a token or an application. */
export interface GivenAccess {
  scopes: ApiScope[];
  /** `null` for every bot of the account. */
  bot_ids: string[] | null;
}

export interface PersonalToken extends GivenAccess {
  id: string;
  name: string;
  /** The token's last characters. */
  hint: string;
  created_at: string;
  expires_at: string | null;
  last_used_at: string | null;
}

export interface CreatedPersonalToken extends PersonalToken {
  /** The token itself, only in the answer to its creation. */
  token: string;
}

export interface NewPersonalToken extends GivenAccess {
  name: string;
  /** `null` for a token that does not expire. */
  expires_in_days: number | null;
}

/** What an outgoing webhook can be told, in the server's order. */
export type WebhookEvent =
  | "deployment.succeeded"
  | "deployment.failed"
  | "runs.failed"
  | "token.rejected"
  | "quota.reached"
  | "bot.suspended";

export const WEBHOOK_EVENTS: readonly WebhookEvent[] = [
  "deployment.succeeded",
  "deployment.failed",
  "runs.failed",
  "token.rejected",
  "quota.reached",
  "bot.suspended",
];

export interface NewOutgoingWebhook {
  url: string;
  events: WebhookEvent[];
}

/** An address Disblock calls when something happens to the bot. */
export interface OutgoingWebhook extends NewOutgoingWebhook {
  id: string;
  enabled: boolean;
  /** On, but past what the bot's plan has: it receives nothing. */
  over_limit: boolean;
  /** When Disblock turned it off, because its address kept failing. */
  gave_up_at: string | null;
  /** The first failure since a delivery last got through. */
  failing_since: string | null;
  created_at: string;
}

export interface OutgoingWebhookWithSecret extends OutgoingWebhook {
  /** The signing secret, only in the answer to its creation. */
  secret: string;
}

export type WebhookDeliveryStatus = "pending" | "delivered" | "failed";

export interface WebhookDelivery {
  id: string;
  event: WebhookEvent | "webhook.test";
  status: WebhookDeliveryStatus;
  attempts: number;
  /** `null` when the address did not answer. */
  response_status: number | null;
  error: string | null;
  created_at: string;
  /** `null` once it is over. */
  next_attempt_at: string | null;
}

/** An application the account authorized. */
export interface AppConnection extends GivenAccess {
  id: string;
  client_name: string;
  client_host: string | null;
  created_at: string;
  last_used_at: string | null;
}

/** What an application asks for, before the account answers. */
export interface AuthorizationReview {
  client_name: string;
  /** The site that vouches for the application, if one does. */
  client_host: string | null;
  /** Where the answer goes; `null` for a program on this computer. */
  returns_to: string | null;
  scopes: ApiScope[];
  username: string;
}

export type AuthorizationDecision = { approved: false } | ({ approved: true } & GivenAccess);
