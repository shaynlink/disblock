/**
 * Which variables hold a value when a block runs: those its trigger gives, those the blocks
 * above it filled, and those only some paths fill. It follows the program the way the bot runs
 * it, through branches, loops, subflows and custom events.
 */
import type * as Blockly from "blockly";
import type { Scope } from "../types.ts";
import { collectionBranches } from "./collectionSlots.ts";
import { completedCommand } from "./completedCommand.ts";

/** `ready`: always filled at that point. `sometimes`: only on some paths, or for some events. */
export type Availability = "ready" | "sometimes";

/**
 * The variables filled at one point of the program, without their braces. Names ending in
 * `NAME`, `ID` or `PATH` stand for any name, `scope:member` for the variables saved there, and
 * `scope:options` and `scope:form` for a command's options and a form's fields.
 */
export interface VariableScope {
  /** The block belongs to no trigger yet, so nothing can be ruled out. */
  open: boolean;
  variables: ReadonlyMap<string, Availability>;
}

const NOTHING: VariableScope = { open: false, variables: new Map() };
const ANYTHING: VariableScope = { open: true, variables: new Map() };

function scopeOf(ready: readonly string[], sometimes: readonly string[] = []): VariableScope {
  return {
    open: false,
    variables: new Map<string, Availability>([
      ...sometimes.map((name): [string, Availability] => [name, "sometimes"]),
      ...ready.map((name): [string, Availability] => [name, "ready"]),
    ]),
  };
}

/** What is filled after both, one following the other. */
function inOrder(...scopes: readonly VariableScope[]): VariableScope {
  const variables = new Map<string, Availability>();
  for (const scope of scopes) {
    for (const [name, availability] of scope.variables) {
      if (variables.get(name) !== "ready") {
        variables.set(name, availability);
      }
    }
  }
  return { open: scopes.some((scope) => scope.open), variables };
}

/** What is filled when exactly one of these paths ran. */
function oneOf(scopes: readonly VariableScope[]): VariableScope {
  const variables = new Map<string, Availability>();
  for (const scope of scopes) {
    for (const name of scope.variables.keys()) {
      const always = scopes.every((other) => other.variables.get(name) === "ready");
      variables.set(name, always ? "ready" : "sometimes");
    }
  }
  return { open: scopes.some((scope) => scope.open), variables };
}

/** What is filled after a path that may not run. */
function perhaps(scope: VariableScope): VariableScope {
  return oneOf([scope, NOTHING]);
}

function without(scope: VariableScope, names: readonly string[]): VariableScope {
  const variables = new Map(scope.variables);
  for (const name of names) {
    variables.delete(name);
  }
  return { ...scope, variables };
}

const ALWAYS = ["now.unix", "event.timestamp", "scope:local"];

/** Runs on a timer belong to no server, and read no saved variable. */
const TIMERS = new Set(["schedule", "at_time", "calendar"]);

const USER_ID = ["user", "user.mention", "user.id", "user.created_timestamp", "scope:user"];
const USER_NAMES = [...USER_ID, "user.name", "user.tag", "user.avatar"];
const USER = [...USER_NAMES, "user.is_bot"];
const SERVER = ["server.id", "scope:guild", "scope:server"];
const MEMBER = [...SERVER, "scope:member"];
const CHANNEL = ["channel", "channel.id", "scope:channel"];
const CHANNEL_DETAILS = ["channel.topic", "channel.parent_id", "channel.nsfw"];
const MESSAGE_ID = ["message.id", "message.jump_url", "scope:message"];
const MESSAGE = [
  ...MESSAGE_ID,
  "message.content",
  "message.author",
  "message.author.id",
  "message.author.name",
  "message.author.tag",
  "message.author.avatar",
];
const PREVIOUS_CHANNEL = ["voice.previous_channel", "voice.previous_channel_id"];
const REACTION = ["emoji", "reaction.emoji"];
const REACTION_DETAILS = ["reaction.emoji.name", "reaction.emoji.id"];

const INTERACTION = [...USER, ...CHANNEL, "channel.name", "channel.type"];
const INTERACTION_DETAILS = [
  ...CHANNEL_DETAILS,
  "interaction.context",
  "interaction.install",
  "interaction.bot_in_guild",
  "interaction.authorizing_guild",
  "interaction.authorizing_user",
];

const memberEvent = scopeOf([...USER, ...MEMBER]);
const messageEvent = scopeOf([...USER, ...MEMBER, ...CHANNEL, ...MESSAGE]);
const reactionEvent = scopeOf(
  [...USER_ID, ...MEMBER, ...CHANNEL, ...MESSAGE_ID, ...REACTION],
  ["user.name", "user.tag", "user.avatar", ...REACTION_DETAILS],
);
const channelEvent = scopeOf(
  [...SERVER, ...CHANNEL, "channel.name", "channel.type"],
  CHANNEL_DETAILS,
);
const roleEvent = scopeOf([...SERVER, "role", "role.id", "role.name"]);
const pollEvent = scopeOf([...USER_ID, ...MEMBER, ...CHANNEL, ...MESSAGE_ID, "poll.answer_id"]);
const interaction = scopeOf([...INTERACTION, ...MEMBER], INTERACTION_DETAILS);
const command = inOrder(interaction, scopeOf(["scope:options"]));
const component = inOrder(interaction, scopeOf(MESSAGE));

/** What each trigger gives, as the server fills it. */
const TRIGGER_VARIABLES: Readonly<Record<string, VariableScope>> = {
  slash_command: command,
  slash_subcommand: command,
  autocomplete: command,
  user_command: inOrder(
    interaction,
    scopeOf(["target", "target.mention", "target.id", "target.name"]),
  ),
  message_command: inOrder(
    interaction,
    scopeOf([
      "target.id",
      "target.name",
      "target.content",
      "target.author",
      "target.author.id",
      ...MESSAGE,
    ]),
  ),
  modal_submit: inOrder(interaction, scopeOf(["scope:form"])),
  button_click: component,
  select_menu_trigger: inOrder(component, scopeOf(["selected"])),
  member_join: memberEvent,
  member_leave: memberEvent,
  member_update: memberEvent,
  member_ban: memberEvent,
  member_unban: memberEvent,
  message_contains: messageEvent,
  message_create: messageEvent,
  message_edit: messageEvent,
  message_delete: scopeOf([...SERVER, ...CHANNEL, ...MESSAGE_ID]),
  reaction_add: reactionEvent,
  reaction_remove: reactionEvent,
  thread_create: scopeOf([...SERVER, ...CHANNEL, "thread.name"], [...USER_ID, "scope:member"]),
  channel_create: channelEvent,
  channel_update: channelEvent,
  channel_delete: channelEvent,
  role_create: roleEvent,
  role_update: roleEvent,
  role_delete: scopeOf([...SERVER, "role", "role.id"], ["role.name"]),
  invite_create: scopeOf([...SERVER, ...CHANNEL, "invite.code"], [...USER_NAMES, "scope:member"]),
  invite_delete: scopeOf([...SERVER, ...CHANNEL, "invite.code"]),
  guild_scheduled_event: scopeOf(
    [...SERVER, "event.id", "event.name"],
    ["event.description", ...USER_NAMES, ...CHANNEL, "scope:member"],
  ),
  audit_log_entry_create: scopeOf(
    [...SERVER, "audit.action"],
    [...USER_ID, "scope:member", "audit.target_id", "audit.reason"],
  ),
  stage_instance_event: scopeOf([...SERVER, ...CHANNEL, "stage.topic"]),
  webhooks_update: scopeOf([...SERVER, ...CHANNEL]),
  guild_expressions_update: scopeOf([...SERVER, "expression.count"]),
  automod_execution: scopeOf(
    [...USER_ID, ...MEMBER, "automod.rule_id", "automod.content"],
    ["automod.keyword", ...CHANNEL, ...MESSAGE_ID],
  ),
  poll_vote_add: pollEvent,
  poll_vote_remove: pollEvent,
  voice_state_update: scopeOf(
    [...USER_ID, ...MEMBER],
    ["user.name", "user.tag", "user.avatar", ...CHANNEL, ...PREVIOUS_CHANNEL],
  ),
  voice_join: scopeOf(
    [...USER_ID, ...MEMBER, ...CHANNEL],
    ["user.name", "user.tag", "user.avatar", ...PREVIOUS_CHANNEL],
  ),
  voice_leave: scopeOf(
    [...USER_ID, ...MEMBER, ...CHANNEL],
    ["user.name", "user.tag", "user.avatar"],
  ),
  voice_move: scopeOf(
    [...USER_ID, ...MEMBER, ...CHANNEL, ...PREVIOUS_CHANNEL],
    ["user.name", "user.tag", "user.avatar"],
  ),
  schedule: NOTHING,
  rss_item: NOTHING,
  at_time: NOTHING,
  calendar: NOTHING,
  webhook_received: scopeOf([
    "webhook.name",
    "webhook.method",
    "webhook.body",
    "webhook.json.PATH",
    "webhook.header.NAME",
    "webhook.query.NAME",
  ]),
};

/** The triggers whose failed run a "when a run fails" trigger follows. */
const FAILING_ROOTS: ReadonlySet<string> = new Set([
  // Nobody waits for failed suggestions: no other trigger follows them.
  ...Object.keys(TRIGGER_VARIABLES).filter((type) => type !== "autocomplete"),
  "custom_event",
]);

/** Events a member subscribes to only name the event by its ID. */
const SUBSCRIBER_KINDS = new Set(["user_add", "user_remove"]);

/** The blocks that fill variables for what comes after them. */
export const PRODUCERS: Readonly<Record<string, readonly string[]>> = {
  create_channel: ["created.channel", "created.channel.id"],
  create_temporary_voice: ["created.channel", "created.channel.id"],
  create_role: ["created.role", "created.role.id"],
  create_invite: ["created.invite.code", "created.invite.url"],
  create_scheduled_event: ["created.event.id"],
  create_webhook: ["created.webhook.id"],
  create_guild_emoji: ["created.emoji.id"],
  create_guild_sticker: ["created.sticker.id"],
  flow_schedule_task: ["created.task.id"],
  flow_http_request: ["http.json.PATH", "http.body", "http.status", "http.ok", "http.header.NAME"],
  flow_discord_read: [
    "discord.read.json.PATH",
    "discord.read.json",
    "discord.read.count",
    "discord.read.found",
  ],
};

const COOLDOWN = ["cooldown.remaining", "cooldown.until", "cooldown.until.unix"];

/** The block that fills a variable, when one block does. */
export function producerOf(name: string): string | null {
  for (const [type, names] of Object.entries(PRODUCERS)) {
    if (names.some((produced) => produced === name || produced === familyOf(name))) {
      return type;
    }
  }
  return COOLDOWN.includes(name) ? "flow_cooldown" : null;
}

const FAMILIES = [
  "option.NAME",
  "modal.ID",
  "webhook.json.PATH",
  "webhook.header.NAME",
  "webhook.query.NAME",
  "http.json.PATH",
  "http.header.NAME",
  "discord.read.json.PATH",
];

/** The variable a name is one of, such as `http.json.PATH` for `http.json.user.name`. */
export function familyOf(name: string): string | null {
  return (
    FAMILIES.find((family) => {
      const prefix = family.slice(0, family.lastIndexOf(".") + 1);
      return name.startsWith(prefix) && name.length > prefix.length;
    }) ?? null
  );
}

function fieldText(block: Blockly.Block, name: string): string {
  return String(block.getFieldValue(name) ?? "").trim();
}

export interface VariableWrite {
  scope: Scope;
  name: string;
}

/** The scope and name fields of every block that writes a variable. */
const WRITERS: Readonly<Record<string, { scope: string; name: string }>> = {
  variable_set: { scope: "SCOPE", name: "NAME" },
  variable_set_ttl: { scope: "SCOPE", name: "NAME" },
  variable_change: { scope: "SCOPE", name: "NAME" },
  variable_compare_and_set: { scope: "SCOPE", name: "NAME" },
  variable_list_append: { scope: "SCOPE", name: "NAME" },
  variable_list_remove: { scope: "SCOPE", name: "NAME" },
  variable_object_set: { scope: "SCOPE", name: "NAME" },
  score_set: { scope: "SCOPE", name: "NAME" },
  score_change: { scope: "SCOPE", name: "NAME" },
  flow_schedule_task: { scope: "RESULT_SCOPE", name: "RESULT_NAME" },
};

/** The variables of this run a block fills under a name of its own. */
const LOCAL_RESULTS: Readonly<Record<string, readonly string[]>> = {
  variable_compare_and_set: ["RESULT_VAR"],
  mutex_acquire: ["RESULT_VAR"],
  flow_repeat: ["INDEX_VAR"],
  flow_for_each: ["ITEM_VAR"],
  flow_for_each_value: ["ITEM_VAR", "INDEX_VAR"],
  flow_try_catch: ["ERROR_VAR"],
};

function localResults(block: Blockly.Block): string[] {
  return (LOCAL_RESULTS[block.type] ?? []).map((field) => fieldText(block, field)).filter(Boolean);
}

/** The parameters of a subflow, as variables of the run. */
export function subflowParameters(definition: Blockly.Block): string[] {
  return fieldText(definition, "PARAMETERS")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

/** Every variable a block writes. */
export function variableWrites(block: Blockly.Block): VariableWrite[] {
  const writes: VariableWrite[] = localResults(block).map((name) => ({ scope: "local", name }));
  const fields = WRITERS[block.type];
  const name = fields ? fieldText(block, fields.name) : "";
  if (fields && name) {
    writes.push({ scope: fieldText(block, fields.scope) as Scope, name });
  }
  if (block.type === "subflow_def") {
    writes.push(
      ...subflowParameters(block).map((name): VariableWrite => ({ scope: "local", name })),
    );
  }
  if (block.type === "flow_return") {
    writes.push({ scope: "local", name: "result" });
  }
  return writes;
}

const locals = (names: readonly string[]): string[] => names.map((name) => `var:${name}`);

/** Follows one workspace. Make a new one after the program changed. */
export class VariableFlow {
  private readonly blocks: readonly Blockly.Block[];
  private readonly entries = new Map<string, VariableScope>();
  /** The stacks being followed, so that a subflow calling itself ends. */
  private readonly following = new Set<string>();

  constructor(workspace: Blockly.Workspace) {
    this.blocks = workspace.getAllBlocks(false).filter((block) => block.isEnabled());
  }

  private named(types: readonly string[], field: string, name: string): Blockly.Block[] {
    return this.blocks.filter(
      (block) => types.includes(block.type) && fieldText(block, field) === name,
    );
  }

  /** The variables filled when a block runs; for a value, when the block holding it does. */
  at(block: Blockly.Block): VariableScope {
    let statement = block;
    while (statement.outputConnection) {
      const parent = statement.getParent();
      if (!parent) {
        return ANYTHING;
      }
      statement = parent;
    }
    return this.before(statement);
  }

  private before(statement: Blockly.Block): VariableScope {
    const above: VariableScope[] = [];
    for (let block = statement; ;) {
      const previous = block.getPreviousBlock();
      if (!previous) {
        const root = this.entering(block);
        return inOrder(root, ...above);
      }
      if (previous.getNextBlock() === block) {
        above.push(this.after(previous));
      } else {
        const input = previous.getInputWithBlock(block)?.name ?? "";
        above.push(this.inside(previous, input));
      }
      block = previous;
    }
  }

  /** What a stack starts with: what its trigger gives, or what its callers have. */
  private entering(root: Blockly.Block): VariableScope {
    const known = this.entries.get(root.id);
    if (known) {
      return known;
    }
    if (this.following.has(root.id)) {
      return NOTHING;
    }
    this.following.add(root.id);
    const scope = this.entryScope(root);
    this.following.delete(root.id);
    if (this.following.size === 0) {
      this.entries.set(root.id, scope);
    }
    return scope;
  }

  private entryScope(root: Blockly.Block): VariableScope {
    if (root.type === "subflow_def") {
      const calls = this.named(["subflow_call"], "NAME", fieldText(root, "NAME"));
      const callers = calls.map((call) => this.before(call));
      return inOrder(
        callers.length > 0 ? oneOf(callers) : ANYTHING,
        scopeOf(locals(subflowParameters(root))),
      );
    }
    if (root.type === "custom_event") {
      const name = fieldText(root, "NAME");
      const emitters = this.named(["emit_custom_event"], "NAME", name).map((block) =>
        this.before(block),
      );
      const later =
        this.named(["flow_schedule_task", "rss_read"], "NAME", name).length > 0 ||
        this.named(["flow_debounce"], "EVENT", name).length > 0;
      const runs = later ? [...emitters, scopeOf([...ALWAYS, "scope:bot"])] : emitters;
      return runs.length > 0 ? oneOf(runs) : ANYTHING;
    }
    if (root.type === "on_error") {
      const failing = this.blocks
        .filter((block) => FAILING_ROOTS.has(block.type))
        .map((block) => this.entering(block));
      return inOrder(
        scopeOf([...ALWAYS, "scope:bot", "error.message", "error.trigger"]),
        failing.length > 0 ? oneOf(failing) : NOTHING,
      );
    }
    const given = TRIGGER_VARIABLES[root.type];
    if (!given) {
      return ANYTHING;
    }
    return inOrder(
      this.whereItRuns(root, given),
      scopeOf(TIMERS.has(root.type) ? ALWAYS : [...ALWAYS, "scope:bot"]),
      this.inputsOf(root),
    );
  }

  /** A command usable in private messages has no server there. */
  private whereItRuns(root: Blockly.Block, given: VariableScope): VariableScope {
    if (root.type === "guild_scheduled_event" && SUBSCRIBER_KINDS.has(fieldText(root, "KIND"))) {
      return inOrder(
        without(given, ["event.name", "event.description", ...CHANNEL, ...USER_NAMES]),
        scopeOf([...USER_ID, ...MEMBER]),
      );
    }
    const command = root.type === "autocomplete" ? completedCommand(root) : root;
    const contexts = command ? fieldText(command, "CONTEXTS") : "";
    if (contexts === "" || contexts === "guild") {
      return given;
    }
    return inOrder(without(given, MEMBER), perhaps(scopeOf(MEMBER)));
  }

  /** The options of a command, or the fields of the form a modal trigger answers to. */
  private inputsOf(root: Blockly.Block): VariableScope {
    if (root.type === "modal_submit") {
      const fields = this.modalFields(fieldText(root, "ID"));
      return fields
        ? scopeOf(
            [],
            fields.map((field) => `modal.${fieldText(field, "ID")}`),
          )
        : scopeOf(["modal.ID"]);
    }
    if (root.type === "autocomplete") {
      // The command is half written: only the text being typed is sure to be there.
      const typed = `option.${fieldText(root, "OPTION")}`;
      const command = completedCommand(root);
      const names = command
        ? statementsIn(command, "OPTIONS").map((option) => `option.${fieldText(option, "NAME")}`)
        : [];
      return scopeOf(
        [typed],
        names.filter((name) => name !== typed),
      );
    }
    const ready: string[] = [];
    const sometimes: string[] = [];
    for (const option of statementsIn(root, "OPTIONS")) {
      const required = option.getFieldValue("REQUIRED") === "TRUE";
      (required ? ready : sometimes).push(`option.${fieldText(option, "NAME")}`);
    }
    return scopeOf(ready, sometimes);
  }

  /** The fields of the forms with this ID, or null when the program opens none. */
  modalFields(id: string): Blockly.Block[] | null {
    const forms = this.named(["show_modal"], "ID", id);
    return forms.length > 0 ? forms.flatMap((form) => statementsIn(form, "INPUTS")) : null;
  }

  /** What a block fills for the blocks inside one of its inputs. */
  private inside(block: Blockly.Block, input: string): VariableScope {
    switch (block.type) {
      case "flow_repeat":
      case "flow_while":
      case "flow_for_each":
      case "flow_for_each_value":
        return inOrder(scopeOf(locals(localResults(block))), perhaps(this.through(block, input)));
      case "flow_cooldown":
      case "flow_throttle":
        return scopeOf(COOLDOWN);
      case "flow_try_catch":
        return input === "CATCH"
          ? inOrder(perhaps(this.through(block, "TRY")), scopeOf(locals(localResults(block))))
          : NOTHING;
      default:
        return NOTHING;
    }
  }

  /** What a block leaves filled for the blocks below it. */
  private after(block: Blockly.Block): VariableScope {
    if (!block.isEnabled()) {
      return NOTHING;
    }
    const own = scopeOf([
      ...(PRODUCERS[block.type === "flow_http_json_request" ? "flow_http_request" : block.type] ??
        []),
      ...variableWrites(block)
        .filter(({ scope }) => scope === "local")
        .map(({ name }) => `var:${name}`),
    ]);
    switch (block.type) {
      case "logic_if":
        return oneOf(["THEN", "ELSE"].map((input) => this.through(block, input)));
      case "logic_if_elseif":
        return oneOf(["THEN1", "THEN2", "ELSE"].map((input) => this.through(block, input)));
      case "logic_switch_three":
        return oneOf(
          [...collectionBranches(block.type, block.saveExtraState?.()), "DEFAULT"].map((input) =>
            this.through(block, input),
          ),
        );
      case "logic_if_only":
        return perhaps(this.through(block, "THEN"));
      case "flow_sample":
        return perhaps(this.through(block, "ACTIONS"));
      case "flow_cooldown":
      case "flow_throttle":
        return perhaps(this.through(block, "ON_COOLDOWN"));
      case "flow_repeat":
      case "flow_while":
      case "flow_for_each":
      case "flow_for_each_value":
        return perhaps(inOrder(own, this.through(block, "DO")));
      case "flow_try_catch":
        return oneOf([
          this.through(block, "TRY"),
          inOrder(own, perhaps(this.through(block, "TRY")), this.through(block, "CATCH")),
        ]);
      case "subflow_call":
        return this.calling(["subflow_def"], fieldText(block, "NAME"));
      case "emit_custom_event":
        return this.calling(["custom_event"], fieldText(block, "NAME"));
      default:
        return inOrder(own, this.through(block, "ACTIONS"));
    }
  }

  /** What running the stacks with this name fills. */
  private calling(types: readonly string[], name: string): VariableScope {
    const stacks = this.named(types, "NAME", name).filter((root) => !this.following.has(root.id));
    return inOrder(
      NOTHING,
      ...stacks.map((root) => {
        this.following.add(root.id);
        const filled = this.through(root, "ACTIONS");
        this.following.delete(root.id);
        return root.type === "subflow_def"
          ? without(filled, locals(subflowParameters(root)))
          : filled;
      }),
    );
  }

  /** What the whole chain in an input fills. */
  private through(block: Blockly.Block, input: string): VariableScope {
    return inOrder(
      NOTHING,
      ...statementsIn(block, input).map((statement) => this.after(statement)),
    );
  }

  /** The variables any enabled block writes, by scope. `server` is the former name of `guild`. */
  writtenNames(scope: Scope): Set<string> {
    const stored = storedScope(scope);
    return new Set(
      this.blocks
        .flatMap(variableWrites)
        .filter((write) => storedScope(write.scope) === stored)
        .map(({ name }) => name),
    );
  }
}

function storedScope(scope: Scope): Scope {
  return scope === "server" ? "guild" : scope;
}

/** The enabled blocks of one of a block's statement inputs, in order. */
export function statementsIn(block: Blockly.Block, input: string): Blockly.Block[] {
  const statements: Blockly.Block[] = [];
  for (
    let statement = block.getInputTargetBlock(input);
    statement;
    statement = statement.getNextBlock()
  ) {
    if (statement.isEnabled()) {
      statements.push(statement);
    }
  }
  return statements;
}

/** Whether a variable is filled in a scope, or null when it is not. */
export function availabilityOf(
  name: string,
  { open, variables }: VariableScope,
): Availability | null {
  const family = familyOf(name);
  const found = variables.get(name) ?? (family ? variables.get(family) : undefined);
  return found ?? (open ? "sometimes" : null);
}
