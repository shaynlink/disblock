import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { APP_COPY } from "../lib/i18nCopy.ts";
import { registerBlocks } from "./blocks.ts";
import { CONTEXT_FIELDS, PLACEHOLDER_ENTRIES } from "./placeholders.ts";
import { loadProgram } from "./slotFields.ts";
import { blockSnippets } from "./snippets.ts";
import { botTemplates } from "./templates.ts";
import { TextVariables, unavailableVariables } from "./textVariables.ts";

const BOT_TEMPLATES = botTemplates("en");

type BlockState = Blockly.serialization.blocks.State;

const problems = APP_COPY.en.editor.variables.problems;

beforeAll(() => {
  registerBlocks("en");
});

/** Blocks one under the other, as one state. */
function chain(...states: BlockState[]): { block: BlockState } {
  return {
    block: states.reduceRight((next, state) => ({ ...state, next: { block: next } })),
  };
}

function workspaceOf(...blocks: BlockState[]): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  loadProgram({ blocks: { languageVersion: 0, blocks } }, workspace);
  return workspace;
}

const say = (content: string, id = "say"): BlockState => ({
  type: "send_message",
  id,
  fields: { CONTENT: content, CHANNEL_ID: "123456789012345678" },
});

const on = (type: string, ...actions: BlockState[]): BlockState => ({
  type,
  id: type,
  inputs: { ACTIONS: chain(...actions) },
});

const setLocal = (name: string): BlockState => ({
  type: "variable_set",
  fields: { SCOPE: "local", NAME: name },
  inputs: { VALUE: { shadow: { type: "value_text", fields: { TEXT: "1" } } } },
});

const messages = (...blocks: BlockState[]): string[] =>
  unavailableVariables(workspaceOf(...blocks), problems, "en").map(({ message }) => message);

const offered = (block: string, ...blocks: BlockState[]) => {
  const workspace = workspaceOf(...blocks);
  return new TextVariables(workspace, "en").offered(workspace.getBlockById(block)!, "CONTENT");
};

describe("unavailableVariables", () => {
  it.each(BOT_TEMPLATES.map((template) => [template.id, template.build({})] as const))(
    "finds nothing to say about the %s template",
    (_id, state) => {
      const workspace = new Blockly.Workspace();
      loadProgram(state, workspace);
      expect(unavailableVariables(workspace, problems, "en")).toEqual([]);
    },
  );

  it.each(blockSnippets("en").map((snippet) => [snippet.id, snippet] as const))(
    "finds nothing to say about the %s snippet",
    (_id, snippet) => {
      // A snippet may read a variable the program it is added to sets.
      const reads = new Set(
        [...JSON.stringify(snippet.state).matchAll(/"NAME":"(\w+)"/g)].map(([, name]) =>
          problems.neverSet("", name),
        ),
      );
      expect(messages(snippet.state).filter((message) => !reads.has(message))).toEqual([]);
    },
  );

  it("tells what the trigger does not give", () => {
    expect(messages(on("schedule", say("Hello {user}")))).toEqual([problems.unavailable("{user}")]);
    expect(messages(on("member_join", say("Hello {user} in {channel}")))).toEqual([
      problems.unavailable("{channel}"),
    ]);
    expect(messages(on("message_create", say("{message.content} {channel}")))).toEqual([]);
    expect(messages(on("schedule", say("{member:xp}")))).toEqual([
      problems.unavailable("{member:xp}"),
    ]);
  });

  it("gives a trigger for failed runs what the runs it follows have", () => {
    const failed = on("on_error", say("{error.message} {error.trigger} {user}"));
    expect(messages(on("schedule", say("Hello", "other")), failed)).toEqual([
      problems.unavailable("{user}"),
    ]);
    expect(messages(on("member_join", say("Hello", "other")), failed)).toEqual([]);
    expect(messages(on("member_join", say("{error.message}")))).toEqual([
      problems.unavailable("{error.message}"),
    ]);
  });

  it("suggests the right name for a misspelt variable, and leaves other braces alone", () => {
    expect(messages(on("member_join", say("Hi {username} {usr}")))).toEqual([
      problems.unknown("{username}", "{user.name}"),
      problems.unknown("{usr}", "{user}"),
    ]);
    expect(messages(on("member_join", say('{"a": 1} {} {2,3} function() { return }')))).toEqual([]);
  });

  it("asks for the block that fills a variable, before the one reading it", () => {
    const create: BlockState = { type: "create_channel", fields: { NAME: "help" } };
    const read = say("See {created.channel}");
    expect(messages(on("member_join", read, create))).toHaveLength(1);
    expect(messages(on("member_join", read, create))[0]).toContain("{created.channel} needs a");
    expect(messages(on("member_join", create, read))).toEqual([]);
  });

  it("tells when a value is read before it exists", () => {
    const request: BlockState = {
      type: "flow_http_request",
      fields: { URL: "https://example.com" },
    };
    const check: BlockState = {
      type: "logic_if_only",
      inputs: {
        CONDITION: {
          block: {
            type: "logic_compare",
            inputs: {
              LEFT: { shadow: { type: "value_text", fields: { TEXT: "{http.ok}" } } },
              RIGHT: { shadow: { type: "value_text", fields: { TEXT: "true" } } },
            },
          },
        },
        THEN: chain(say("{http.body}")),
      },
    };
    expect(messages(on("member_join", request, check))).toEqual([problems.tooEarly("{http.ok}")]);
  });

  it("follows the variables of a run through the blocks", () => {
    expect(messages(on("member_join", say("{var:count}"), setLocal("count")))).toEqual([
      problems.setLater("{var:count}", "count"),
    ]);
    expect(messages(on("member_join", setLocal("count"), say("{var:count}")))).toEqual([]);
    expect(messages(on("member_join", say("{var:count}")))).toEqual([
      problems.neverSet("{var:count}", "count"),
    ]);
    const loop: BlockState = {
      type: "flow_repeat",
      fields: { INDEX_VAR: "turn" },
      inputs: { DO: chain(say("{var:turn}", "inside")) },
    };
    expect(messages(on("member_join", loop))).toEqual([]);
  });

  it("gives a subflow what its callers have, and its callers what it sets", () => {
    const helper: BlockState = {
      type: "subflow_def",
      fields: { NAME: "helper", PARAMETERS: "who" },
      inputs: { ACTIONS: chain(say("{var:who} {user}"), setLocal("done")) },
    };
    const call: BlockState = { type: "subflow_call", fields: { NAME: "helper" } };
    expect(messages(helper, on("member_join", call, say("{var:done}", "after")))).toEqual([]);
    expect(messages(helper, on("schedule", call))).toEqual([problems.unavailable("{user}")]);
    expect(messages(helper)).toEqual([]);
  });

  it("ends on a subflow that calls itself", () => {
    const call: BlockState = { type: "subflow_call", fields: { NAME: "again" } };
    const again: BlockState = {
      type: "subflow_def",
      fields: { NAME: "again" },
      inputs: { ACTIONS: chain(call, say("{user}")) },
    };
    expect(messages(again, on("member_join", call))).toEqual([]);
  });

  it("knows the options of the command and the fields of the form", () => {
    const command = (text: string): BlockState => ({
      type: "slash_command",
      fields: { NAME: "ask" },
      inputs: {
        OPTIONS: { block: { type: "command_option", fields: { NAME: "topic", REQUIRED: true } } },
        ACTIONS: chain(say(text)),
      },
    });
    expect(messages(command("{option.topic}"))).toEqual([]);
    expect(messages(command("{option.reason}"))).toEqual([
      problems.unknownOption("{option.reason}", "reason"),
    ]);

    const form: BlockState = {
      type: "slash_command",
      fields: { NAME: "form" },
      inputs: {
        ACTIONS: {
          block: {
            type: "show_modal",
            fields: { ID: "contact" },
            inputs: { INPUTS: { block: { type: "modal_text_input", fields: { ID: "email" } } } },
          },
        },
      },
    };
    const submit: BlockState = {
      ...on("modal_submit", say("{modal.email} {modal.phone}")),
      fields: { ID: "contact" },
    };
    expect(messages(form, submit)).toEqual([problems.unknownField("{modal.phone}", "phone")]);
  });

  it("checks fields Discord gets as typed, and secrets outside of requests", () => {
    const embed: BlockState = {
      type: "send_rich_message",
      fields: { CONTENT: "{secret:key}" },
      inputs: {
        EMBEDS: {
          block: {
            type: "embed",
            inputs: {
              PARTS: { block: { type: "embed_image", fields: { URL: "{user.avatar}" } } },
            },
          },
        },
      },
    };
    expect(messages(on("member_join", embed)).sort()).toEqual(
      [problems.fixedField("{user.avatar}"), problems.secret("{secret:key}")].sort(),
    );
  });
});

describe("TextVariables.offered", () => {
  it("offers what the program defines first, and only what is available", () => {
    const tokens = offered("say", on("member_join", setLocal("count"), say(""))).map(
      ({ token }) => token,
    );
    expect(tokens[0]).toBe("{var:count}");
    expect(tokens).toContain("{user.name}");
    expect(tokens).not.toContain("{channel}");
    expect(tokens).not.toContain("{created.channel}");
  });

  it("marks what only some paths fill", () => {
    const either: BlockState = {
      type: "logic_if_only",
      inputs: { THEN: chain(setLocal("vip")) },
    };
    const vip = offered("say", on("member_join", either, say(""))).find(
      ({ token }) => token === "{var:vip}",
    );
    expect(vip?.availability).toBe("sometimes");
  });

  it("takes an option's words and type from its block", () => {
    const variables = offered("say", {
      type: "slash_command",
      fields: { NAME: "roll" },
      inputs: {
        OPTIONS: {
          block: {
            type: "command_option",
            fields: { NAME: "dice", KIND: "integer", DESCRIPTION: "How many dice", REQUIRED: true },
          },
        },
        ACTIONS: chain(say("")),
      },
    });
    expect(variables[0]).toMatchObject({
      token: "{option.dice}",
      type: "Number",
      description: "How many dice",
      availability: "ready",
    });
  });
});

describe("the variable catalogue", () => {
  it("lists each variable once, and every one a block reads", () => {
    const tokens = PLACEHOLDER_ENTRIES.map(({ token }) => token);
    expect(new Set(tokens).size).toBe(tokens.length);
    const listed = new Set([...tokens, "{reaction.emoji}"]);
    expect(Object.values(CONTEXT_FIELDS).filter((token) => !listed.has(token))).toEqual([]);
  });

  it("keeps secrets out of hashes and signatures, even in a request", () => {
    const request = (value: BlockState): BlockState => ({
      type: "flow_http_json_request",
      fields: { URL: "https://example.com" },
      inputs: { JSON: { block: value } },
    });
    const secret = { shadow: { type: "value_text", fields: { TEXT: "{secret:key}" } } };
    expect(
      messages(on("member_join", request({ type: "value_slug", inputs: { VALUE: secret } }))),
    ).toEqual([]);
    const signed: BlockState[] = [
      { type: "value_text_hmac", inputs: { KEY: secret } },
      { type: "value_text_hash", inputs: { VALUE: secret } },
    ];
    for (const value of signed) {
      expect(messages(on("member_join", request(value)))).toEqual([
        problems.secret("{secret:key}"),
      ]);
    }
  });
});
