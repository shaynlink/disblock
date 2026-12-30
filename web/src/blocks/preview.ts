import type {
  AttachmentSpec,
  ComponentRow,
  Embed,
  ModalInputSpec,
  PollSpec,
  Program,
  Statement,
  Trigger,
} from "../types.ts";
import type { ProgramMap, StatementNode } from "./generate.ts";
import { isLayout } from "../discord/layout.ts";
import { type Watermark, applyLayoutWatermark, applyWatermark } from "./watermark.ts";
import { autocompleteCommand } from "./autocomplete.ts";
import { calendarLabel } from "./calendar.ts";
import { type ListPages, answerButtons, listPage } from "./ownButtons.ts";

export interface PreviewMessage {
  handlerIndex: number;
  blockId?: string;
  trigger: string;
  kind:
    | "reply"
    | "interaction follow-up"
    | "message"
    | "temporary message"
    | "updated message"
    | "direct message"
    | "modal"
    | "forum post"
    | "webhook"
    | `webhook (${string})`;
  content: string;
  embeds?: Embed[];
  components?: ComponentRow[];
  poll?: PollSpec;
  attachments?: AttachmentSpec[];
  modal?: { id?: string; title: string; inputs: ModalInputSpec[] };
  ephemeral: boolean;
  /** The whole list, when the message shows one page of it. */
  pages?: ListPages;
  condition?:
    | "when the condition is met"
    | "otherwise"
    | "in each repeat iteration"
    | "in each turn of the while loop"
    | "for each list item"
    | "while on cooldown"
    | "when they confirm"
    | "when they decline";
}

export function triggerLabel(trigger: Trigger): string {
  switch (trigger.type) {
    case "slash_command":
      return `/${trigger.name || "command"}`;
    case "slash_subcommand":
      return trigger.group
        ? `/${trigger.command || "command"} ${trigger.group} ${trigger.subcommand || "sub"}`
        : `/${trigger.command || "command"} ${trigger.subcommand || "sub"}`;
    case "user_command":
      return `user menu “${trigger.name || "…"}”`;
    case "message_command":
      return `message menu “${trigger.name || "…"}”`;
    case "modal_submit":
      return `modal “${trigger.id || "…"}” is submitted`;
    case "member_join":
      return "a member joining";
    case "member_leave":
      return "a member leaving";
    case "member_update":
      return "a member updating";
    case "member_ban":
      return "a member being banned";
    case "member_unban":
      return "a user being unbanned";
    case "message_contains":
      return `a message containing “${trigger.pattern || "…"}”`;
    case "message_create":
      return "a message being created";
    case "message_edit":
      return "a message being edited";
    case "message_delete":
      return "a message being deleted";
    case "reaction_add":
      return "a reaction being added";
    case "reaction_remove":
      return "a reaction being removed";
    case "thread_create":
      return "a thread being created";
    case "channel_create":
      return "a channel being created";
    case "channel_update":
      return "a channel being updated";
    case "channel_delete":
      return "a channel being deleted";
    case "role_create":
      return "a role being created";
    case "role_update":
      return "a role being updated";
    case "role_delete":
      return "a role being deleted";
    case "invite_create":
      return "an invite being created";
    case "invite_delete":
      return "an invite being deleted";
    case "guild_scheduled_event":
      return `a scheduled event being ${trigger.kind.replace("user_", "")}`;
    case "audit_log_entry_create":
      return "an audit log entry being created";
    case "stage_instance_event":
      return `a Stage instance being ${trigger.kind}d`;
    case "webhooks_update":
      return "channel webhooks updating";
    case "guild_expressions_update":
      return `server ${trigger.kind} updating`;
    case "automod_execution":
      return trigger.rule_id ? `AutoMod rule ${trigger.rule_id} runs` : "AutoMod runs";
    case "poll_vote_add":
      return "someone voting on a poll";
    case "poll_vote_remove":
      return "someone removing a poll vote";
    case "voice_state_update":
      return "a voice state changing";
    case "voice_join":
      return "a member joining a voice channel";
    case "voice_leave":
      return "a member leaving a voice channel";
    case "voice_move":
      return "a member switching voice channel";
    case "button_click":
      return `button “${trigger.id || "…"}”`;
    case "select_menu":
      return `menu “${trigger.id || "…"}”`;
    case "schedule":
      return `every ${trigger.interval} ${trigger.unit}`;
    case "at_time":
      return `at <t:${trigger.timestamp}:F>`;
    case "calendar":
      return calendarLabel(trigger);
    case "rss_item":
      return `RSS item · ${trigger.url}`;
    case "custom_event":
      return `custom event “${trigger.name || "…"}”`;
    case "autocomplete":
      return `typing in “${trigger.option || "…"}” of ${autocompleteCommand(trigger)}`;
    case "on_error":
      return "a run that failed";
    case "webhook_received":
      return `webhook “${trigger.name || "…"}”`;
  }
}

function asPreviewMessage(
  statement: Statement,
  handlerIndex: number,
  trigger: string,
  condition: PreviewMessage["condition"],
): PreviewMessage | null {
  switch (statement.type) {
    case "reply":
      return {
        handlerIndex,
        trigger,
        kind: "reply",
        content: statement.content,
        embeds: statement.embeds,
        components: statement.components,
        ...(statement.poll ? { poll: statement.poll } : {}),
        ...(statement.attachments ? { attachments: statement.attachments } : {}),
        ephemeral: statement.ephemeral,
        condition,
      };
    case "confirm":
      return {
        handlerIndex,
        trigger,
        kind: "reply",
        content: statement.content,
        components: answerButtons(statement.yes_label, statement.no_label, statement.style),
        ephemeral: statement.ephemeral,
        condition,
      };
    case "paginate": {
      const perPage = Math.max(1, statement.per_page);
      const items = Array.from({ length: perPage + 1 }, (_, index) => `Item ${index + 1}`);
      return {
        handlerIndex,
        trigger,
        kind: "reply",
        content: "",
        ...listPage({ title: statement.title, items, perPage }, 0, 0),
        ephemeral: statement.ephemeral,
        condition,
      };
    }
    case "send_message":
      return {
        handlerIndex,
        trigger,
        kind: "message",
        content: statement.content,
        embeds: statement.embeds,
        components: statement.components,
        ...(statement.poll ? { poll: statement.poll } : {}),
        ...(statement.attachments ? { attachments: statement.attachments } : {}),
        ephemeral: false,
        condition,
      };
    case "send_temporary_message":
      return {
        handlerIndex,
        trigger,
        kind: "temporary message",
        content: statement.content,
        ephemeral: false,
        condition,
      };
    case "update_message":
    case "edit_message":
    case "edit_original_interaction_response":
      return {
        handlerIndex,
        trigger,
        kind: "updated message",
        content: statement.content,
        ...("embeds" in statement ? { embeds: statement.embeds } : {}),
        ...("components" in statement ? { components: statement.components } : {}),
        ephemeral: false,
        condition,
      };
    case "direct_message":
      return {
        handlerIndex,
        trigger,
        kind: "direct message",
        content: statement.content,
        ephemeral: false,
        condition,
      };
    case "execute_webhook":
      return {
        handlerIndex,
        trigger,
        kind: statement.username ? `webhook (${statement.username})` : "webhook",
        content: statement.content,
        embeds: statement.embeds,
        ephemeral: false,
        condition,
      };
    case "show_modal":
      return {
        handlerIndex,
        trigger,
        kind: "modal",
        content: "",
        modal: { id: statement.id, title: statement.title, inputs: statement.inputs },
        ephemeral: false,
        condition,
      };
    case "create_forum_post":
      return {
        handlerIndex,
        trigger,
        kind: "forum post",
        content: statement.content,
        embeds: [
          {
            title: statement.title,
            fields: [],
            timestamp: false,
          },
          ...(statement.embeds ?? []),
        ],
        ephemeral: false,
        condition,
      };
    default:
      return null;
  }
}

const LOOP_LABELS = {
  repeat: "in each repeat iteration",
  while: "in each turn of the while loop",
  for_each: "for each list item",
  for_each_value: "for each list item",
} as const satisfies Record<string, PreviewMessage["condition"]>;

function collectMessages(
  statements: Statement[],
  handlerIndex: number,
  trigger: string,
  condition: PreviewMessage["condition"],
  subflowsByName: Map<string, Statement[]>,
  visitedSubflows: Set<string>,
  nodes?: StatementNode[],
  subflowNodesByName?: Map<string, StatementNode[] | undefined>,
): PreviewMessage[] {
  const messages: PreviewMessage[] = [];
  for (let index = 0; index < statements.length; index++) {
    const statement = statements[index]!;
    const node = nodes?.[index];
    if (statement.type === "if") {
      messages.push(
        ...collectMessages(
          statement.then,
          handlerIndex,
          trigger,
          "when the condition is met",
          subflowsByName,
          visitedSubflows,
          node?.then,
          subflowNodesByName,
        ),
        ...collectMessages(
          statement.else,
          handlerIndex,
          trigger,
          "otherwise",
          subflowsByName,
          visitedSubflows,
          node?.else,
          subflowNodesByName,
        ),
      );
      continue;
    }
    if (
      statement.type === "repeat" ||
      statement.type === "while" ||
      statement.type === "for_each" ||
      statement.type === "for_each_value"
    ) {
      messages.push(
        ...collectMessages(
          statement.do,
          handlerIndex,
          trigger,
          LOOP_LABELS[statement.type],
          subflowsByName,
          visitedSubflows,
          node?.then,
          subflowNodesByName,
        ),
      );
      continue;
    }
    if (statement.type === "cooldown") {
      messages.push(
        ...collectMessages(
          statement.on_cooldown,
          handlerIndex,
          trigger,
          "while on cooldown",
          subflowsByName,
          visitedSubflows,
          node?.then,
          subflowNodesByName,
        ),
      );
      continue;
    }
    if (statement.type === "call_subflow") {
      if (visitedSubflows.has(statement.name)) {
        continue;
      }
      const actions = subflowsByName.get(statement.name);
      if (!actions) {
        continue;
      }
      visitedSubflows.add(statement.name);
      messages.push(
        ...collectMessages(
          actions,
          handlerIndex,
          trigger,
          condition,
          subflowsByName,
          visitedSubflows,
          subflowNodesByName?.get(statement.name),
          subflowNodesByName,
        ),
      );
      visitedSubflows.delete(statement.name);
      continue;
    }
    const message = asPreviewMessage(statement, handlerIndex, trigger, condition);
    if (message) {
      messages.push(node?.blockId ? { ...message, blockId: node.blockId } : message);
    }
    if (statement.type === "confirm") {
      for (const [branch, branchNodes, answer] of [
        [statement.then, node?.then, "when they confirm"],
        [statement.else, node?.else, "when they decline"],
      ] as const) {
        messages.push(
          ...collectMessages(
            branch,
            handlerIndex,
            trigger,
            answer,
            subflowsByName,
            visitedSubflows,
            branchNodes,
            subflowNodesByName,
          ),
        );
      }
    }
  }
  return messages;
}

/**
 * Add the watermark to a message as the runtime sends it. A forum post's
 * first embed only shows the thread's title, which Discord gets as the
 * thread name, so it never carries the mark.
 */
function watermarkMessage(message: PreviewMessage, watermark: Watermark): PreviewMessage {
  if (message.components && isLayout(message.components)) {
    return {
      ...message,
      components: applyLayoutWatermark({
        content: message.content,
        components: message.components,
        files: message.attachments?.length ?? 0,
      }),
    };
  }
  if (!message.embeds?.length) {
    return message;
  }
  if (message.kind === "forum post") {
    const [title, ...embeds] = message.embeds;
    return embeds.length > 0
      ? { ...message, embeds: [title!, ...applyWatermark(embeds, watermark.iconUrl)] }
      : message;
  }
  return { ...message, embeds: applyWatermark(message.embeds, watermark.iconUrl) };
}

/**
 * The message-producing parts of a program, in their workspace order, with
 * the watermark when the bot's plan adds one.
 */
export function getPreviewMessages(
  program: Program,
  map?: ProgramMap | null,
  watermark?: Watermark | null,
): PreviewMessage[] {
  const subflowsByName = new Map<string, Statement[]>(
    (program.subflows ?? []).map((subflow) => [subflow.name, subflow.actions]),
  );
  const subflowNodesByName = new Map<string, StatementNode[] | undefined>(
    (program.subflows ?? []).map((subflow, idx) => [subflow.name, map?.subflows?.[idx]?.actions]),
  );
  const messages = program.handlers.flatMap((handler, handlerIndex) =>
    collectMessages(
      handler.actions,
      handlerIndex,
      triggerLabel(handler.trigger),
      undefined,
      subflowsByName,
      new Set(),
      map?.handlers[handlerIndex]?.actions,
      subflowNodesByName,
    ),
  );
  return watermark ? messages.map((message) => watermarkMessage(message, watermark)) : messages;
}

/** Replace runtime placeholders with stable sample data for the visual preview. */
export function previewText(value: string): string {
  return value
    .replaceAll("{user.name}", "SampleUser")
    .replaceAll("{user.id}", "123456789012345678")
    .replaceAll("{user}", "@SampleUser")
    .replaceAll("{channel.id}", "123456789012345679")
    .replaceAll("{channel.name}", "general")
    .replaceAll("{channel}", "#general")
    .replaceAll("{created.channel.id}", "123456789012345680")
    .replaceAll("{created.channel}", "#ticket-sample")
    .replaceAll("{role.id}", "123456789012345681")
    .replaceAll("{role.name}", "Moderators")
    .replaceAll("{role}", "@Moderators")
    .replaceAll("{created.role.id}", "123456789012345682")
    .replaceAll("{created.role}", "@New Role")
    .replaceAll("{message.id}", "123456789012345678")
    .replaceAll("{message.content}", "Sample message text")
    .replaceAll("{emoji}", "🎉")
    .replaceAll("{selected}", "First option")
    .replaceAll("{target.name}", "TargetUser")
    .replaceAll("{target.id}", "987654321098765432")
    .replaceAll("{target.content}", "Right-clicked message")
    .replaceAll("{target.author.id}", "987654321098765432")
    .replaceAll("{target.author}", "@TargetUser")
    .replaceAll("{target}", "@TargetUser")
    .replaceAll("{thread.name}", "Discussion")
    .replaceAll("{invite.code}", "abc123")
    .replaceAll("{created.invite.code}", "xyz789")
    .replaceAll("{created.invite.url}", "https://discord.gg/xyz789")
    .replaceAll("{created.event.id}", "123456789012345683")
    .replaceAll("{created.webhook.id}", "123456789012345684")
    .replaceAll("{created.task.id}", "8cb4f0e2-90fb-4b54-a802-cc8fb95ebf86")
    .replaceAll("{audit.action}", "MemberBanAdd")
    .replaceAll("{audit.target_id}", "987654321012345678")
    .replaceAll("{audit.reason}", "Violation of server rules")
    .replaceAll("{stage.topic}", "Community Town Hall")
    .replaceAll("{voice.previous_channel}", "#Lobby")
    .replaceAll("{voice.previous_channel_id}", "123456789012345685")
    .replaceAll("{expression.count}", "42")
    .replaceAll("{now.unix}", "1700000000")
    .replaceAll("{automod.rule_id}", "111222333444555666")
    .replaceAll("{automod.keyword}", "blocked")
    .replaceAll("{automod.content}", "flagged message")
    .replaceAll("{poll.answer_id}", "1")
    .replace(/\{option\.[^}]+\}/g, "example")
    .replace(/\{modal\.[^}]+\}/g, "Submitted text")
    .replace(/\{(?:var|member|server):[^}]+\}/g, "42");
}
