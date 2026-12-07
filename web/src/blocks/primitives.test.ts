import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { getBlockCatalog } from "./catalog.ts";
import { generateProgram } from "./generate.ts";

beforeAll(() => {
  registerBlocks();
});

function workspaceFrom(state: object): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
}

describe("primitive utility blocks", () => {
  it("publishes and generates unfiltered message, channel-update, and role-update triggers", () => {
    const types = new Set(getBlockCatalog().map((entry) => entry.type));
    for (const type of ["message_create", "channel_update", "role_update"]) {
      expect(types).toContain(type);
    }

    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [{ type: "message_create" }, { type: "channel_update" }, { type: "role_update" }],
      },
    });

    expect(generateProgram(workspace).handlers.map((handler) => handler.trigger)).toEqual([
      { type: "message_create" },
      { type: "channel_update" },
      { type: "role_update" },
    ]);
  });

  it("publishes the advanced numeric and text primitives in the catalog", () => {
    const types = new Set(getBlockCatalog().map((entry) => entry.type));
    for (const type of [
      "value_decimal",
      "value_number_unary",
      "value_number_binary",
      "value_clamp",
      "value_map_range",
      "value_random_decimal",
      "logic_number_test",
      "logic_between",
      "logic_xor",
      "logic_is_discord_id",
      "logic_is_email",
      "logic_is_url",
      "value_text_substring",
      "value_text_truncate",
      "value_parse_number",
    ]) {
      expect(types.has(type)).toBe(true);
    }
  });

  it("publishes and generates exclusive-or", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "exactly_one" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "logic_xor",
                        inputs: {
                          LEFT: { block: { type: "logic_boolean", fields: { VALUE: "true" } } },
                          RIGHT: { block: { type: "logic_boolean", fields: { VALUE: "false" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "exactly_one",
        value: {
          type: "xor",
          left: { type: "boolean", value: true },
          right: { type: "boolean", value: false },
        },
      },
    ]);
  });

  it("publishes and generates a Discord ID validator", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("logic_is_discord_id");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "valid" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "logic_is_discord_id",
                        inputs: {
                          VALUE: {
                            block: {
                              type: "value_text",
                              fields: { TEXT: "123456789012345678" },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "valid",
        value: {
          type: "is_discord_id",
          value: { type: "text", value: "123456789012345678" },
        },
      },
    ]);
  });

  it("publishes and generates an email validator", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("logic_is_email");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "valid" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "logic_is_email",
                        inputs: {
                          VALUE: {
                            block: { type: "value_text", fields: { TEXT: "ada@example.com" } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });
    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "valid",
        value: { type: "is_email", value: { type: "text", value: "ada@example.com" } },
      },
    ]);
  });

  it("publishes and generates a URL validator", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("logic_is_url");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "valid" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "logic_is_url",
                        inputs: {
                          VALUE: {
                            block: { type: "value_text", fields: { TEXT: "https://example.com" } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });
    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "valid",
        value: { type: "is_url", value: { type: "text", value: "https://example.com" } },
      },
    ]);
  });

  it("publishes and generates native collection and JSON primitives", () => {
    const types = new Set(getBlockCatalog().map((entry) => entry.type));
    for (const type of [
      "value_list_split",
      "value_list_slice",
      "value_list_unique",
      "logic_list_contains_value",
      "logic_object_has_key",
      "value_json_parse",
      "value_json_path",
      "value_object_set",
      "value_object_keys",
      "value_object_values",
      "value_object_entries",
      "value_object_merge",
    ]) {
      expect(types.has(type)).toBe(true);
    }

    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "items" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_list_unique",
                        inputs: {
                          LIST: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: { type: "value_text", fields: { TEXT: "[1,1,2]" } },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "items",
        value: {
          type: "list_unique",
          list: { type: "json_parse", value: { type: "text", value: "[1,1,2]" } },
        },
      },
    ]);
  });

  it("publishes and generates an object field existence check", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "has_verified" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "logic_object_has_key",
                        inputs: {
                          OBJECT: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_text",
                                    fields: { TEXT: '{"verified":null}' },
                                  },
                                },
                              },
                            },
                          },
                          KEY: { block: { type: "value_text", fields: { TEXT: "verified" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "has_verified",
        value: {
          type: "object_has_key",
          object: {
            type: "json_parse",
            value: { type: "text", value: '{"verified":null}' },
          },
          key: { type: "text", value: "verified" },
        },
      },
    ]);
  });

  it("generates Base64 text transforms", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "encoded" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_text_op",
                        fields: { OP: "base64_encode" },
                        inputs: {
                          VALUE: { block: { type: "value_text", fields: { TEXT: "Hello 👋" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "encoded",
        value: {
          type: "text_op",
          op: "base64_encode",
          value: { type: "text", value: "Hello 👋" },
        },
      },
    ]);
  });

  it("generates an escape mentions text transform", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "safe" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_text_op",
                        fields: { OP: "escape_mentions" },
                        inputs: {
                          VALUE: { block: { type: "value_text", fields: { TEXT: "@everyone" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "safe",
        value: {
          type: "text_op",
          op: "escape_mentions",
          value: { type: "text", value: "@everyone" },
        },
      },
    ]);
  });

  it("generates SHA-256 text transforms", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "digest" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_text_op",
                        fields: { OP: "sha256" },
                        inputs: {
                          VALUE: { block: { type: "value_text", fields: { TEXT: "hello" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "digest",
        value: {
          type: "text_op",
          op: "sha256",
          value: { type: "text", value: "hello" },
        },
      },
    ]);
  });

  it("publishes and generates a UUID v4 value", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("value_generate_uuid");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "correlation_id" },
                  inputs: { VALUE: { block: { type: "value_generate_uuid" } } },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "correlation_id",
        value: { type: "generate_uuid" },
      },
    ]);
  });

  it("publishes and generates an explicit boolean parser", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("value_parse_boolean");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "enabled" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_parse_boolean",
                        inputs: {
                          VALUE: { block: { type: "value_text", fields: { TEXT: "yes" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "enabled",
        value: { type: "parse_boolean", value: { type: "text", value: "yes" } },
      },
    ]);
  });

  it("publishes and generates a native value length", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("value_length_of");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "count" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_length_of",
                        inputs: {
                          VALUE: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: { type: "value_text", fields: { TEXT: "[1,2,3]" } },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "count",
        value: {
          type: "value_length",
          value: {
            type: "json_parse",
            value: { type: "text", value: "[1,2,3]" },
          },
        },
      },
    ]);
  });

  it("publishes and generates a number formatter", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("value_format_number");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "price" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_format_number",
                        inputs: {
                          VALUE: { block: { type: "value_decimal", fields: { VALUE: "12345.6" } } },
                          DECIMALS: { block: { type: "value_number", fields: { NUM: 2 } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "price",
        value: {
          type: "format_number",
          value: { type: "decimal", value: "12345.6" },
          decimals: { type: "number", value: 2 },
        },
      },
    ]);
  });

  it("publishes and generates a UTC day boundary", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("value_date_boundary");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "day_end" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_date_boundary",
                        fields: { BOUNDARY: "end" },
                        inputs: {
                          TIMESTAMP: {
                            block: { type: "value_number", fields: { NUM: 1704151800 } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "day_end",
        value: {
          type: "date_boundary",
          timestamp: { type: "number", value: 1704151800 },
          end: true,
        },
      },
    ]);
  });

  it("publishes and generates a timezone day boundary", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_date_boundary_timezone",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "local_day_end" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_date_boundary_timezone",
                        fields: { BOUNDARY: "end" },
                        inputs: {
                          TIMESTAMP: {
                            block: { type: "value_number", fields: { NUM: 1711845000 } },
                          },
                          TIMEZONE: {
                            block: { type: "value_text", fields: { TEXT: "Europe/Paris" } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "local_day_end",
        value: {
          type: "date_boundary_timezone",
          timestamp: { type: "number", value: 1711845000 },
          timezone: { type: "text", value: "Europe/Paris" },
          end: true,
        },
      },
    ]);
  });

  it("publishes and generates a UTC timestamp from calendar parts", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_date_from_parts",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "timestamp" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_date_from_parts",
                        inputs: {
                          YEAR: { block: { type: "value_number", fields: { NUM: 2024 } } },
                          MONTH: { block: { type: "value_number", fields: { NUM: 2 } } },
                          DAY: { block: { type: "value_number", fields: { NUM: 29 } } },
                          HOUR: { block: { type: "value_number", fields: { NUM: 12 } } },
                          MINUTE: { block: { type: "value_number", fields: { NUM: 34 } } },
                          SECOND: { block: { type: "value_number", fields: { NUM: 56 } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "timestamp",
        value: {
          type: "date_from_parts",
          year: { type: "number", value: 2024 },
          month: { type: "number", value: 2 },
          day: { type: "number", value: 29 },
          hour: { type: "number", value: 12 },
          minute: { type: "number", value: 34 },
          second: { type: "number", value: 56 },
        },
      },
    ]);
  });

  it("publishes and generates fixed UTC offset formatting", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_date_format_offset",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "local_time" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_date_format_offset",
                        fields: { FORMAT: "date_time" },
                        inputs: {
                          TIMESTAMP: {
                            block: { type: "value_number", fields: { NUM: 1704067200 } },
                          },
                          OFFSET: { block: { type: "value_number", fields: { NUM: 330 } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "local_time",
        value: {
          type: "date_format_offset",
          timestamp: { type: "number", value: 1704067200 },
          offset_minutes: { type: "number", value: 330 },
          format: "date_time",
        },
      },
    ]);
  });

  it("publishes and generates IANA timezone formatting", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_date_format_timezone",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "local_time" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_date_format_timezone",
                        fields: { FORMAT: "date_time" },
                        inputs: {
                          TIMESTAMP: {
                            block: { type: "value_number", fields: { NUM: 1704067200 } },
                          },
                          TIMEZONE: {
                            block: { type: "value_text", fields: { TEXT: "Europe/Paris" } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "local_time",
        value: {
          type: "date_format_timezone",
          timestamp: { type: "number", value: 1704067200 },
          timezone: { type: "text", value: "Europe/Paris" },
          format: "date_time",
        },
      },
    ]);
  });

  it("publishes and generates IANA calendar parts", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_date_part_timezone",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "local_hour" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_date_part_timezone",
                        fields: { PART: "hour" },
                        inputs: {
                          TIMESTAMP: {
                            block: { type: "value_number", fields: { NUM: 1711845000 } },
                          },
                          TIMEZONE: {
                            block: { type: "value_text", fields: { TEXT: "Europe/Paris" } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "local_hour",
        value: {
          type: "date_part_timezone",
          timestamp: { type: "number", value: 1711845000 },
          timezone: { type: "text", value: "Europe/Paris" },
          part: "hour",
        },
      },
    ]);
  });

  it("publishes and generates a regex match", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("logic_regex_matches");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "matches" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "logic_regex_matches",
                        inputs: {
                          TEXT: { block: { type: "value_text", fields: { TEXT: "hello 42" } } },
                          PATTERN: {
                            block: { type: "value_text", fields: { TEXT: "^hello \\d+$" } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "matches",
        value: {
          type: "regex_matches",
          text: { type: "text", value: "hello 42" },
          pattern: { type: "text", value: "^hello \\d+$" },
        },
      },
    ]);
  });

  it("publishes and generates regex validation", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("logic_regex_is_valid");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "valid" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "logic_regex_is_valid",
                        inputs: {
                          PATTERN: { block: { type: "value_text", fields: { TEXT: "\\d+" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "valid",
        value: { type: "regex_is_valid", pattern: { type: "text", value: "\\d+" } },
      },
    ]);
  });

  it("publishes and generates the first regex match", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_regex_find_first",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "ticket" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_regex_find_first",
                        inputs: {
                          TEXT: {
                            block: { type: "value_text", fields: { TEXT: "Ticket #42, then #99" } },
                          },
                          PATTERN: { block: { type: "value_text", fields: { TEXT: "#\\d+" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "ticket",
        value: {
          type: "regex_find_first",
          text: { type: "text", value: "Ticket #42, then #99" },
          pattern: { type: "text", value: "#\\d+" },
        },
      },
    ]);
  });

  it("publishes and generates all regex matches", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("value_regex_find_all");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "tickets" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_regex_find_all",
                        inputs: {
                          TEXT: {
                            block: { type: "value_text", fields: { TEXT: "Ticket 42, then 99" } },
                          },
                          PATTERN: { block: { type: "value_text", fields: { TEXT: "\\d+" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "tickets",
        value: {
          type: "regex_find_all",
          text: { type: "text", value: "Ticket 42, then 99" },
          pattern: { type: "text", value: "\\d+" },
        },
      },
    ]);
  });

  it("publishes and generates regex replacement", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("value_regex_replace");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "masked" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_regex_replace",
                        inputs: {
                          TEXT: {
                            block: { type: "value_text", fields: { TEXT: "Ticket 42, then 99" } },
                          },
                          PATTERN: { block: { type: "value_text", fields: { TEXT: "\\d+" } } },
                          REPLACEMENT: { block: { type: "value_text", fields: { TEXT: "#" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "masked",
        value: {
          type: "regex_replace",
          text: { type: "text", value: "Ticket 42, then 99" },
          pattern: { type: "text", value: "\\d+" },
          replacement: { type: "text", value: "#" },
        },
      },
    ]);
  });

  it("publishes and generates a named regex group", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_regex_named_group",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "ticket" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_regex_named_group",
                        inputs: {
                          TEXT: { block: { type: "value_text", fields: { TEXT: "Ticket 42" } } },
                          PATTERN: {
                            block: { type: "value_text", fields: { TEXT: "Ticket (?P<id>\\d+)" } },
                          },
                          GROUP: { block: { type: "value_text", fields: { TEXT: "id" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "ticket",
        value: {
          type: "regex_named_group",
          text: { type: "text", value: "Ticket 42" },
          pattern: { type: "text", value: "Ticket (?P<id>\\d+)" },
          group: { type: "text", value: "id" },
        },
      },
    ]);
  });

  it("publishes and generates CSV conversion primitives", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("value_csv_parse");
    expect(catalog).toContain("value_csv_stringify");

    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "parsed" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_csv_parse",
                        inputs: {
                          VALUE: {
                            block: {
                              type: "value_text",
                              fields: { TEXT: 'alpha,"bravo,charlie"' },
                            },
                          },
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "member", NAME: "serialized" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_csv_stringify",
                            inputs: {
                              LIST: {
                                block: {
                                  type: "value_csv_parse",
                                  inputs: {
                                    VALUE: {
                                      block: {
                                        type: "value_text",
                                        fields: { TEXT: 'alpha,"bravo,charlie"' },
                                      },
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "parsed",
        value: { type: "csv_parse", value: { type: "text", value: 'alpha,"bravo,charlie"' } },
      },
      {
        type: "set_variable",
        scope: "member",
        name: "serialized",
        value: {
          type: "csv_stringify",
          list: { type: "csv_parse", value: { type: "text", value: 'alpha,"bravo,charlie"' } },
        },
      },
    ]);
  });

  it("publishes and generates any/all role checks", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("logic_has_any_role");
    expect(catalog).toContain("logic_has_all_roles");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "any" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "logic_has_any_role",
                        inputs: {
                          ROLES: {
                            block: {
                              type: "value_list_split",
                              fields: { SEPARATOR: "," },
                              inputs: {
                                TEXT: {
                                  block: {
                                    type: "value_text",
                                    fields: { TEXT: "111111111111111111,222222222222222222" },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "member", NAME: "all" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "logic_has_all_roles",
                            inputs: {
                              ROLES: {
                                block: {
                                  type: "value_list_split",
                                  fields: { SEPARATOR: "," },
                                  inputs: {
                                    TEXT: {
                                      block: {
                                        type: "value_text",
                                        fields: { TEXT: "111111111111111111,222222222222222222" },
                                      },
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "any",
        value: {
          type: "has_any_role",
          roles: {
            type: "split_text",
            text: { type: "text", value: "111111111111111111,222222222222222222" },
            separator: ",",
          },
        },
      },
      {
        type: "set_variable",
        scope: "member",
        name: "all",
        value: {
          type: "has_all_roles",
          roles: {
            type: "split_text",
            text: { type: "text", value: "111111111111111111,222222222222222222" },
            separator: ",",
          },
        },
      },
    ]);
  });

  it("publishes and generates null and defined-value checks", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("value_null");
    expect(catalog).toContain("logic_is_defined");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "missing" },
                  inputs: { VALUE: { block: { type: "value_null" } } },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "member", NAME: "defined" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "logic_is_defined",
                            inputs: { VALUE: { block: { type: "value_null" } } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      { type: "set_variable", scope: "member", name: "missing", value: { type: "null" } },
      {
        type: "set_variable",
        scope: "member",
        name: "defined",
        value: { type: "is_defined", value: { type: "null" } },
      },
    ]);
  });

  it("publishes and generates empty native collections", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("value_empty_list");
    expect(catalog).toContain("value_empty_object");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "list" },
                  inputs: { VALUE: { block: { type: "value_empty_list" } } },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "member", NAME: "object" },
                      inputs: { VALUE: { block: { type: "value_empty_object" } } },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      { type: "set_variable", scope: "member", name: "list", value: { type: "empty_list" } },
      {
        type: "set_variable",
        scope: "member",
        name: "object",
        value: { type: "empty_object" },
      },
    ]);
  });

  it("publishes and generates native list append", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_list_append_native",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "items" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_list_append_native",
                        inputs: {
                          LIST: { block: { type: "value_empty_list" } },
                          ITEM: { block: { type: "value_text", fields: { TEXT: "first" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "items",
        value: {
          type: "list_append_native",
          list: { type: "empty_list" },
          item: { type: "text", value: "first" },
        },
      },
    ]);
  });

  it("publishes and generates native list concatenation", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("value_list_concat");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "items" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_list_concat",
                        inputs: {
                          LEFT: { block: { type: "value_empty_list" } },
                          RIGHT: {
                            block: {
                              type: "value_list_append_native",
                              inputs: {
                                LIST: { block: { type: "value_empty_list" } },
                                ITEM: { block: { type: "value_text", fields: { TEXT: "last" } } },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "items",
        value: {
          type: "list_concat",
          left: { type: "empty_list" },
          right: {
            type: "list_append_native",
            list: { type: "empty_list" },
            item: { type: "text", value: "last" },
          },
        },
      },
    ]);
  });

  it("publishes and generates native list value counting", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_list_count_value",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "count" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_list_count_value",
                        inputs: {
                          LIST: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_text",
                                    fields: { TEXT: '["red","blue","red"]' },
                                  },
                                },
                              },
                            },
                          },
                          ITEM: { block: { type: "value_text", fields: { TEXT: "red" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "count",
        value: {
          type: "list_count_value",
          list: {
            type: "json_parse",
            value: { type: "text", value: '["red","blue","red"]' },
          },
          item: { type: "text", value: "red" },
        },
      },
    ]);
  });

  it("publishes and generates weighted random choice", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_random_choice_weighted",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "pick" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_random_choice_weighted",
                        inputs: {
                          ITEMS: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_text",
                                    fields: { TEXT: '["rare","common"]' },
                                  },
                                },
                              },
                            },
                          },
                          WEIGHTS: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_text",
                                    fields: { TEXT: "[1,9]" },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "pick",
        value: {
          type: "random_choice_weighted",
          items: {
            type: "json_parse",
            value: { type: "text", value: '["rare","common"]' },
          },
          weights: {
            type: "json_parse",
            value: { type: "text", value: "[1,9]" },
          },
        },
      },
    ]);
  });

  it("publishes and generates native list value removal", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_list_remove_value",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "items" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_list_remove_value",
                        inputs: {
                          LIST: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_text",
                                    fields: { TEXT: '["first","second","first"]' },
                                  },
                                },
                              },
                            },
                          },
                          ITEM: { block: { type: "value_text", fields: { TEXT: "first" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "items",
        value: {
          type: "list_remove_value",
          list: {
            type: "json_parse",
            value: { type: "text", value: '["first","second","first"]' },
          },
          item: { type: "text", value: "first" },
        },
      },
    ]);
  });

  it("publishes and generates a Discord mention from an ID", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "value_discord_mention",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "staff" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_discord_mention",
                        fields: { KIND: "role" },
                        inputs: {
                          ID: {
                            block: {
                              type: "value_text",
                              fields: { TEXT: "333333333333333333" },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "staff",
        value: {
          type: "mention",
          kind: "role",
          id: { type: "text", value: "333333333333333333" },
        },
      },
    ]);
  });

  it("publishes and generates a Discord message link", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("value_message_link");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "link" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_message_link",
                        inputs: {
                          GUILD_ID: {
                            block: {
                              type: "value_text",
                              fields: { TEXT: "111111111111111111" },
                            },
                          },
                          CHANNEL_ID: {
                            block: {
                              type: "value_text",
                              fields: { TEXT: "222222222222222222" },
                            },
                          },
                          MESSAGE_ID: {
                            block: {
                              type: "value_text",
                              fields: { TEXT: "333333333333333333" },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "link",
        value: {
          type: "message_link",
          guild_id: { type: "text", value: "111111111111111111" },
          channel_id: { type: "text", value: "222222222222222222" },
          message_id: { type: "text", value: "333333333333333333" },
        },
      },
    ]);
  });

  it("publishes and generates native object values, entries, and merge", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "profile" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_object_merge",
                        inputs: {
                          LEFT: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_text",
                                    fields: { TEXT: '{"name":"Ada","points":2}' },
                                  },
                                },
                              },
                            },
                          },
                          RIGHT: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_text",
                                    fields: { TEXT: '{"points":3,"rank":"gold"}' },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "profile",
        value: {
          type: "object_merge",
          left: {
            type: "json_parse",
            value: { type: "text", value: '{"name":"Ada","points":2}' },
          },
          right: {
            type: "json_parse",
            value: { type: "text", value: '{"points":3,"rank":"gold"}' },
          },
        },
      },
    ]);
  });

  it("publishes and generates a simple JSON path", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "second_role" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_json_path",
                        inputs: {
                          VALUE: {
                            block: {
                              type: "value_json_parse",
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_text",
                                    fields: { TEXT: '{"roles":["reader","moderator"]}' },
                                  },
                                },
                              },
                            },
                          },
                          PATH: { block: { type: "value_text", fields: { TEXT: "roles[1]" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "second_role",
        value: {
          type: "json_path",
          value: {
            type: "json_parse",
            value: { type: "text", value: '{"roles":["reader","moderator"]}' },
          },
          path: { type: "text", value: "roles[1]" },
        },
      },
    ]);
  });

  it("publishes and generates atomic stored-collection actions", () => {
    const types = new Set(getBlockCatalog().map((entry) => entry.type));
    for (const type of [
      "variable_default",
      "variable_delete",
      "variable_list_append",
      "variable_list_remove",
      "variable_object_set",
    ]) {
      expect(types.has(type)).toBe(true);
    }

    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_list_append",
                  fields: { SCOPE: "member", NAME: "bag", UNIQUE: true },
                  inputs: {
                    ITEM: { block: { type: "value_text", fields: { TEXT: "Ruby" } } },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "append_variable_list",
        scope: "member",
        name: "bag",
        item: { type: "text", value: "Ruby" },
        unique: true,
      },
    ]);
  });

  it("publishes and generates persistent variable TTL actions", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("variable_set_ttl");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set_ttl",
                  fields: { SCOPE: "member", NAME: "verification_code" },
                  inputs: {
                    VALUE: { block: { type: "value_text", fields: { TEXT: "123456" } } },
                    TTL: { block: { type: "value_number", fields: { NUM: 300 } } },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable_ttl",
        scope: "member",
        name: "verification_code",
        value: { type: "text", value: "123456" },
        ttl_seconds: { type: "number", value: 300 },
      },
    ]);
  });

  it("publishes and generates stored keys by prefix", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("variable_keys");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "ticket_keys" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "variable_keys",
                        fields: { SCOPE: "guild", PREFIX: "ticket_" },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "ticket_keys",
        value: { type: "variable_keys", scope: "guild", prefix: "ticket_" },
      },
    ]);
  });

  it("publishes and generates a computed stored-variable read", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("stored_variable");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "current_ticket" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "stored_variable",
                        fields: { SCOPE: "member" },
                        inputs: {
                          NAME: { block: { type: "value_text", fields: { TEXT: "ticket_open" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "current_ticket",
        value: {
          type: "stored_variable",
          scope: "member",
          name: { type: "text", value: "ticket_open" },
        },
      },
    ]);
  });

  it("publishes and generates a computed stored-variable write", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("stored_variable_set");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "stored_variable_set",
                  fields: { SCOPE: "member" },
                  inputs: {
                    VALUE: { block: { type: "value_number", fields: { NUM: 8 } } },
                    NAME: { block: { type: "value_text", fields: { TEXT: "ticket_42" } } },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_stored_variable",
        scope: "member",
        name: { type: "text", value: "ticket_42" },
        value: { type: "number", value: 8 },
      },
    ]);
  });

  it("generates an exact-decimal expression tree from composed utility blocks", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "discount" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_number_binary",
                        fields: { OP: "percent_of" },
                        inputs: {
                          LEFT: { block: { type: "value_decimal", fields: { VALUE: "12.5" } } },
                          RIGHT: { block: { type: "value_number", fields: { NUM: 80 } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "discount",
        value: {
          type: "number_binary",
          op: "percent_of",
          left: { type: "decimal", value: "12.5" },
          right: { type: "number", value: 80 },
        },
      },
    ]);
  });

  it("publishes and generates a temporary message", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "send_temporary_message",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "send_temporary_message",
                  fields: {
                    CHANNEL_ID: "123456789012345678",
                    CONTENT: "Welcome {user}!",
                    DELETE_AFTER_SECONDS: 15,
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "send_temporary_message",
        channel_id: "123456789012345678",
        content: "Welcome {user}!",
        delete_after_seconds: 15,
      },
    ]);
  });

  it("publishes and generates a user reaction removal", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("remove_user_reaction");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "reaction_add",
            inputs: {
              ACTIONS: {
                block: {
                  type: "remove_user_reaction",
                  fields: {
                    CHANNEL_ID: "{channel.id}",
                    MESSAGE_ID: "{message.id}",
                    USER_ID: "{user.id}",
                    EMOJI: "👍",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "remove_user_reaction",
        channel_id: "{channel.id}",
        message_id: "{message.id}",
        user_id: "{user.id}",
        emoji: "👍",
      },
    ]);
  });

  it("publishes and generates a role update", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("update_role");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_role",
                  fields: {
                    ROLE_ID: "123456789012345678",
                    NAME: "VIP {user.name}",
                    COLOR: "#22c55e",
                    HOIST: "TRUE",
                    MENTIONABLE: "TRUE",
                    REASON: "promotion",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_role",
        role_id: "123456789012345678",
        name: "VIP {user.name}",
        color: "#22c55e",
        hoist: true,
        mentionable: true,
        reason: "promotion",
      },
    ]);
  });

  it("publishes and generates a role position update", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("set_role_position");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "set_role_position",
                  fields: {
                    ROLE_ID: "{created.role.id}",
                    POSITION: 5,
                    REASON: "priority role",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_role_position",
        role_id: "{created.role.id}",
        position: 5,
        reason: "priority role",
      },
    ]);
  });

  it("publishes and generates a server name and icon update", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("update_guild");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_guild",
                  fields: {
                    NAME: "Community of {user.name}",
                    ICON: "data:image/png;base64,iVBORw0KGgo=",
                    REASON: "rebrand",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_guild",
        name: "Community of {user.name}",
        icon: "data:image/png;base64,iVBORw0KGgo=",
        reason: "rebrand",
      },
    ]);
  });

  it("publishes and generates a server widget update", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("update_guild_widget");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_guild_widget",
                  fields: {
                    ENABLED: "TRUE",
                    CHANNEL_MODE: "set",
                    CHANNEL_ID: "123456789012345678",
                    REASON: "community setup",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_guild_widget",
        enabled: true,
        channel_id: "123456789012345678",
        reason: "community setup",
      },
    ]);
  });

  it("publishes and generates a server rules channel update", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "update_guild_rules_channel",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_guild_rules_channel",
                  fields: {
                    CHANNEL_MODE: "set",
                    CHANNEL_ID: "123456789012345678",
                    REASON: "community setup",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_guild_rules_channel",
        channel_id: "123456789012345678",
        reason: "community setup",
      },
    ]);
  });

  it("publishes and generates a server public updates channel update", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "update_guild_public_updates_channel",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_guild_public_updates_channel",
                  fields: {
                    CHANNEL_MODE: "set",
                    CHANNEL_ID: "123456789012345678",
                    REASON: "community setup",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_guild_public_updates_channel",
        channel_id: "123456789012345678",
        reason: "community setup",
      },
    ]);
  });

  it("publishes and generates a server system channel update", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "update_guild_system_channel",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_guild_system_channel",
                  fields: {
                    CHANNEL_MODE: "set",
                    CHANNEL_ID: "123456789012345678",
                    REASON: "welcomer setup",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_guild_system_channel",
        channel_id: "123456789012345678",
        reason: "welcomer setup",
      },
    ]);
  });

  it("publishes and generates server sticker deletion", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("delete_guild_sticker");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "delete_guild_sticker",
                  fields: {
                    STICKER_ID: "123456789012345678",
                    REASON: "outdated",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "delete_guild_sticker",
        sticker_id: "123456789012345678",
        reason: "outdated",
      },
    ]);
  });

  it("publishes and generates server emoji deletion", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("delete_guild_emoji");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "delete_guild_emoji",
                  fields: {
                    EMOJI_ID: "123456789012345678",
                    REASON: "outdated",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "delete_guild_emoji",
        emoji_id: "123456789012345678",
        reason: "outdated",
      },
    ]);
  });

  it("publishes and generates server emoji creation", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("create_guild_emoji");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_guild_emoji",
                  fields: {
                    NAME: "party",
                    IMAGE: "data:image/png;base64,iVBORw0KGgo=",
                    REASON: "celebration",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "create_guild_emoji",
        name: "party",
        image: "data:image/png;base64,iVBORw0KGgo=",
        reason: "celebration",
      },
    ]);
  });

  it("publishes and generates server sticker creation", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("create_guild_sticker");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_guild_sticker",
                  fields: {
                    NAME: "celebrate",
                    DESCRIPTION: "A celebration sticker",
                    TAGS: "celebrate,party",
                    FILE_BASE64: "AQID",
                    REASON: "celebration",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "create_guild_sticker",
        name: "celebrate",
        description: "A celebration sticker",
        tags: "celebrate,party",
        file_base64: "AQID",
        reason: "celebration",
      },
    ]);
  });

  it("publishes and generates server sticker updates", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("update_guild_sticker");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_guild_sticker",
                  fields: {
                    STICKER_ID: "123456789012345678",
                    NAME: "celebrate",
                    DESCRIPTION: "A celebration sticker",
                    TAGS: "celebrate,party",
                    REASON: "renamed",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_guild_sticker",
        sticker_id: "123456789012345678",
        name: "celebrate",
        description: "A celebration sticker",
        tags: "celebrate,party",
        reason: "renamed",
      },
    ]);
  });

  it("publishes and generates server emoji rename", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain("update_guild_emoji");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_guild_emoji",
                  fields: {
                    EMOJI_ID: "123456789012345678",
                    NAME: "party",
                    REASON: "renamed",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_guild_emoji",
        emoji_id: "123456789012345678",
        name: "party",
        reason: "renamed",
      },
    ]);
  });

  it("publishes and generates AutoMod rule updates", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("update_automod_rule");
    expect(catalog).toContain("delete_automod_rule");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_automod_rule",
                  fields: {
                    RULE_ID: "123456789012345678",
                    NAME: "Blocked {user.name}",
                    ENABLED: "FALSE",
                    REASON: "maintenance",
                  },
                  next: {
                    block: {
                      type: "delete_automod_rule",
                      fields: { RULE_ID: "222222222222222222", REASON: "obsolete" },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_automod_rule",
        rule_id: "123456789012345678",
        name: "Blocked {user.name}",
        enabled: false,
        reason: "maintenance",
      },
      { type: "delete_automod_rule", rule_id: "222222222222222222", reason: "obsolete" },
    ]);
  });

  it("publishes and generates a scheduled event update", () => {
    expect(new Set(getBlockCatalog().map((entry) => entry.type))).toContain(
      "update_scheduled_event",
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_scheduled_event",
                  fields: {
                    EVENT_ID: "123456789012345678",
                    NAME: "Town Hall {user.name}",
                    DESCRIPTION: "Updated schedule",
                    REASON: "agenda changed",
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "update_scheduled_event",
        event_id: "123456789012345678",
        name: "Town Hall {user.name}",
        description: "Updated schedule",
        reason: "agenda changed",
      },
    ]);
  });

  it("publishes and generates original interaction response actions", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("defer_interaction");
    expect(catalog).toContain("edit_original_interaction_response");
    expect(catalog).toContain("delete_original_interaction_response");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "status", DESCRIPTION: "Show status" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "defer_interaction",
                  fields: { EPHEMERAL: "TRUE" },
                  next: {
                    block: {
                      type: "edit_original_interaction_response",
                      fields: { CONTENT: "Ready {user.name}" },
                      inputs: {
                        EMBEDS: {
                          block: { type: "embed", fields: { TITLE: "Status", DESCRIPTION: "" } },
                        },
                      },
                      next: { block: { type: "delete_original_interaction_response" } },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      { type: "defer_interaction", ephemeral: true },
      {
        type: "edit_original_interaction_response",
        content: "Ready {user.name}",
        embeds: [{ title: "Status", color: "#5865F2", fields: [], timestamp: false }],
      },
      { type: "delete_original_interaction_response" },
    ]);
  });

  it("publishes and generates follow-ups, message transfer, and attachment reads", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("followup_interaction");
    expect(catalog).toContain("transfer_message");
    expect(catalog).toContain("flow_discord_read");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "share", DESCRIPTION: "Share a message" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "followup_interaction",
                  fields: { CONTENT: "Copied.", EPHEMERAL: "TRUE" },
                  next: {
                    block: {
                      type: "transfer_message",
                      fields: {
                        KIND: "forward",
                        SOURCE_CHANNEL_ID: "123456789012345678",
                        MESSAGE_ID: "234567890123456789",
                        DESTINATION_CHANNEL_ID: "345678901234567890",
                      },
                      next: {
                        block: {
                          type: "flow_discord_read",
                          fields: {
                            KIND: "attachment",
                            IDENTIFIER: "234567890123456789",
                            AUXILIARY_ID: "123456789012345678",
                            ATTACHMENT_INDEX: 2,
                            LIMIT: 25,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      { type: "followup_interaction", content: "Copied.", ephemeral: true },
      {
        type: "transfer_message",
        kind: "forward",
        source_channel_id: "123456789012345678",
        message_id: "234567890123456789",
        destination_channel_id: "345678901234567890",
      },
      {
        type: "discord_read",
        kind: "attachment",
        identifier: "234567890123456789",
        auxiliary_id: "123456789012345678",
        attachment_index: 2,
        limit: 25,
      },
    ]);
  });

  it("publishes and generates observability actions", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("flow_debug_log");
    expect(catalog).toContain("flow_trace_branch");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_debug_log",
                  fields: { MESSAGE: "Joined: {user.name}" },
                  next: {
                    block: { type: "flow_trace_branch", fields: { LABEL: "new-member" } },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      { type: "debug_log", message: "Joined: {user.name}" },
      { type: "trace_branch", label: "new-member" },
    ]);
  });

  it("publishes and generates native iteration, bounded wrappers, and durable debounce", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect([...catalog]).toEqual(
      expect.arrayContaining([
        "flow_for_each_value",
        "flow_parallel",
        "flow_retry",
        "flow_action_timeout",
        "flow_debounce",
      ]),
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "message_contains",
            fields: { PATTERN: "!flow", CASE_SENSITIVE: false },
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_for_each_value",
                  fields: { ITEM_VAR: "item", INDEX_VAR: "index" },
                  inputs: {
                    LIST: {
                      block: {
                        type: "value_json_parse",
                        inputs: {
                          VALUE: { block: { type: "value_text", fields: { TEXT: "[1,2]" } } },
                        },
                      },
                    },
                    DO: { block: { type: "flow_debug_log", fields: { MESSAGE: "{var:item}" } } },
                  },
                  next: {
                    block: {
                      type: "flow_parallel",
                      inputs: {
                        ACTIONS: {
                          block: {
                            type: "flow_http_request",
                            fields: { METHOD: "get", URL: "https://api.example.com/a" },
                            next: {
                              block: { type: "flow_debug_log", fields: { MESSAGE: "fanout" } },
                            },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "flow_retry",
                          fields: { ATTEMPTS: 3, BACKOFF: 2 },
                          inputs: {
                            ACTIONS: {
                              block: {
                                type: "flow_http_request",
                                fields: { METHOD: "get", URL: "https://api.example.com/retry" },
                              },
                            },
                          },
                          next: {
                            block: {
                              type: "flow_action_timeout",
                              fields: { SECONDS: 10 },
                              inputs: {
                                ACTIONS: {
                                  block: {
                                    type: "trigger_typing",
                                    fields: { CHANNEL_ID: "123456789012345678" },
                                  },
                                },
                              },
                              next: {
                                block: {
                                  type: "flow_debounce",
                                  fields: {
                                    SCOPE: "member",
                                    NAME: "typing",
                                    EVENT: "after_typing",
                                  },
                                  inputs: {
                                    SECONDS: {
                                      block: { type: "value_number", fields: { NUM: 5 } },
                                    },
                                    PAYLOAD: { block: { type: "value_empty_object" } },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type: "custom_event",
            fields: { NAME: "after_typing" },
            inputs: {
              ACTIONS: { block: { type: "flow_debug_log", fields: { MESSAGE: "settled" } } },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "for_each_value",
        list: { type: "json_parse", value: { type: "text", value: "[1,2]" } },
        item_var: "item",
        index_var: "index",
        do: [{ type: "debug_log", message: "{var:item}" }],
      },
      {
        type: "parallel",
        actions: [
          {
            type: "http_request",
            method: "get",
            url: "https://api.example.com/a",
            timeout_seconds: 5,
          },
          { type: "debug_log", message: "fanout" },
        ],
      },
      {
        type: "retry",
        attempts: 3,
        backoff_seconds: 2,
        actions: [
          {
            type: "http_request",
            method: "get",
            url: "https://api.example.com/retry",
            timeout_seconds: 5,
          },
        ],
      },
      {
        type: "action_timeout",
        seconds: 10,
        actions: [{ type: "trigger_typing", channel_id: "123456789012345678" }],
      },
      {
        type: "debounce",
        scope: "member",
        key: "typing",
        seconds: { type: "number", value: 5 },
        event_name: "after_typing",
        payload: { type: "empty_object" },
      },
    ]);
  });

  it("publishes and generates measured, sampled, and owner observability actions", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect([...catalog]).toEqual(
      expect.arrayContaining([
        "flow_measure_duration",
        "flow_increment_metric",
        "flow_sample",
        "flow_notify_owner",
      ]),
    );
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_measure_duration",
                  fields: { LABEL: "welcome_delivery" },
                  inputs: {
                    ACTIONS: {
                      block: { type: "flow_debug_log", fields: { MESSAGE: "measured" } },
                    },
                  },
                  next: {
                    block: {
                      type: "flow_increment_metric",
                      fields: { NAME: "members_welcomed" },
                      inputs: { BY: { block: { type: "value_number", fields: { NUM: 1 } } } },
                      next: {
                        block: {
                          type: "flow_sample",
                          fields: { RATE: 100 },
                          inputs: {
                            ACTIONS: {
                              block: {
                                type: "flow_notify_owner",
                                fields: { MESSAGE: "sampled failure" },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "measure_duration",
        label: "welcome_delivery",
        actions: [{ type: "debug_log", message: "measured" }],
      },
      {
        type: "increment_metric",
        name: "members_welcomed",
        by: { type: "number", value: 1 },
      },
      {
        type: "sample",
        rate_percent: 100,
        actions: [{ type: "notify_owner", message: "sampled failure" }],
      },
    ]);
  });

  it("generates current message, reaction, and timestamp context values", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "link" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_current_context",
                        fields: { FIELD: "message_jump_url" },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "local", NAME: "timestamp" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_current_context",
                            fields: { FIELD: "timestamp" },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "variable_set",
                          fields: { SCOPE: "local", NAME: "emojiId" },
                          inputs: {
                            VALUE: {
                              block: {
                                type: "value_current_context",
                                fields: { FIELD: "reaction_emoji_id" },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "local",
        name: "link",
        value: { type: "text", value: "{message.jump_url}" },
      },
      {
        type: "set_variable",
        scope: "local",
        name: "timestamp",
        value: { type: "text", value: "{event.timestamp}" },
      },
      {
        type: "set_variable",
        scope: "local",
        name: "emojiid",
        value: { type: "text", value: "{reaction.emoji.id}" },
      },
    ]);
  });

  it("generates source message author context values", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "author" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_current_context",
                        fields: { FIELD: "message_author_tag" },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "local",
        name: "author",
        value: { type: "text", value: "{message.author.tag}" },
      },
    ]);
  });

  it("publishes current-user bot and account-age context primitives", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("logic_current_user_is_bot");
    expect(catalog).toContain("logic_current_channel_is_nsfw");
    expect(catalog).toContain("logic_member_is_timed_out");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "logic_if",
                  inputs: {
                    CONDITION: { block: { type: "logic_current_user_is_bot" } },
                    THEN: { block: { type: "flow_stop" } },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "if",
        condition: {
          type: "compare",
          op: "equal",
          left: { type: "text", value: "{user.is_bot}" },
          right: { type: "text", value: "true" },
        },
        then: [{ type: "stop" }],
        else: [],
      },
    ]);
  });

  it("publishes current-channel metadata context primitives", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "topic" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_current_context",
                        fields: { FIELD: "channel_topic" },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "logic_if",
                      inputs: {
                        CONDITION: { block: { type: "logic_current_channel_is_nsfw" } },
                        THEN: { block: { type: "flow_stop" } },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "local",
        name: "topic",
        value: { type: "text", value: "{channel.topic}" },
      },
      {
        type: "if",
        condition: {
          type: "compare",
          op: "equal",
          left: { type: "text", value: "{channel.nsfw}" },
          right: { type: "text", value: "true" },
        },
        then: [{ type: "stop" }],
        else: [],
      },
    ]);
  });

  it("publishes the current-member timeout condition", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "logic_if",
                  inputs: {
                    CONDITION: { block: { type: "logic_member_is_timed_out" } },
                    THEN: { block: { type: "flow_stop" } },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "if",
        condition: { type: "member_is_timed_out" },
        then: [{ type: "stop" }],
        else: [],
      },
    ]);
  });

  it("publishes current-user account age as a numeric value", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("value_user_account_age");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "age" },
                  inputs: { VALUE: { block: { type: "value_user_account_age" } } },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "local",
        name: "age",
        value: { type: "user_account_age" },
      },
    ]);
  });

  it("publishes current-member join age as a numeric value", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("value_member_join_age");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "age" },
                  inputs: { VALUE: { block: { type: "value_member_join_age" } } },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "local",
        name: "age",
        value: { type: "member_join_age" },
      },
    ]);
  });

  it("publishes triggering message attachment URLs as a native list", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("value_message_attachment_urls");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "message_contains",
            fields: { TEXT: "upload" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "attachments" },
                  inputs: {
                    VALUE: { block: { type: "value_message_attachment_urls" } },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "local",
        name: "attachments",
        value: { type: "message_attachment_urls" },
      },
    ]);
  });

  it("publishes triggering message embeds as structured objects", () => {
    const catalog = new Set(getBlockCatalog().map((entry) => entry.type));
    expect(catalog).toContain("value_message_embeds");
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "message_contains",
            fields: { PATTERN: "embed", CASE_SENSITIVE: "FALSE" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "embeds" },
                  inputs: { VALUE: { block: { type: "value_message_embeds" } } },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "local",
        name: "embeds",
        value: { type: "message_embeds" },
      },
    ]);
  });

  it("publishes a current-user avatar URL context value", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "avatar" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_current_context",
                        fields: { FIELD: "user_avatar" },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "local",
        name: "avatar",
        value: { type: "text", value: "{user.avatar}" },
      },
    ]);
  });

  it("publishes a current-user tag context value", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "tag" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_current_context",
                        fields: { FIELD: "user_tag" },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "local",
        name: "tag",
        value: { type: "text", value: "{user.tag}" },
      },
    ]);
  });
});
