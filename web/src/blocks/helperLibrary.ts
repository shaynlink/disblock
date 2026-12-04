import type * as Blockly from "blockly";

/**
 * Small, composable helpers which can be copied into any bot. They are ordinary
 * subflows after insertion, so authors retain full ownership and can customise
 * them without a hidden runtime dependency.
 */
export interface HelperLibraryEntry {
  id: string;
  title: string;
  description: string;
  state: Blockly.serialization.blocks.State;
}

export const HELPER_LIBRARY: readonly HelperLibraryEntry[] = [
  {
    id: "send_error",
    title: "Send error",
    description: "Reusable ephemeral interaction error with a message parameter.",
    state: {
      type: "subflow_def",
      fields: { NAME: "send_error", PARAMETERS: "message" },
      inputs: {
        ACTIONS: {
          block: {
            type: "reply",
            fields: { CONTENT: "{local:message}", EPHEMERAL: true },
          },
        },
      },
    },
  },
  {
    id: "require_role",
    title: "Require role",
    description: "Stops the flow after an ephemeral notice when the member lacks a role.",
    state: {
      type: "subflow_def",
      fields: { NAME: "require_role", PARAMETERS: "role_id" },
      inputs: {
        ACTIONS: {
          block: {
            type: "logic_if",
            inputs: {
              CONDITION: {
                block: {
                  type: "logic_not",
                  inputs: {
                    VALUE: { block: { type: "has_role", fields: { ROLE_ID: "{local:role_id}" } } },
                  },
                },
              },
              THEN: {
                block: {
                  type: "reply",
                  fields: { CONTENT: "You do not have permission to do that.", EPHEMERAL: true },
                  next: { block: { type: "flow_stop" } },
                },
              },
            },
          },
        },
      },
    },
  },
  {
    id: "format_leaderboard",
    title: "Format leaderboard",
    description: "A named helper ready to adapt for a score list and message format.",
    state: {
      type: "subflow_def",
      fields: { NAME: "format_leaderboard", PARAMETERS: "scores" },
      inputs: {
        ACTIONS: {
          block: {
            type: "flow_return",
            inputs: {
              VALUE: {
                block: { type: "variable_get", fields: { SCOPE: "local", NAME: "scores" } },
              },
            },
          },
        },
      },
    },
  },
];
