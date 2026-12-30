import type * as Blockly from "blockly";
import type { Locale } from "../i18n/locales.ts";
import { sayIn } from "../lib/say.ts";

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

/** The library, its names, descriptions and replies in one language. */
export function helperLibrary(locale: Locale): readonly HelperLibraryEntry[] {
  const say = sayIn(locale);
  return [
    {
      id: "send_error",
      title: say("Send error", "Envoyer une erreur"),
      description: say(
        "Reusable ephemeral interaction error with a message parameter.",
        "Message d'erreur réutilisable, visible uniquement par la personne, avec le texte en paramètre.",
      ),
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
      title: say("Require role", "Exiger un rôle"),
      description: say(
        "Stops the flow after an ephemeral notice when the member lacks a role.",
        "Arrête le flux après un message visible uniquement par la personne quand le membre n'a pas un rôle.",
      ),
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
                      VALUE: {
                        block: { type: "has_role", fields: { ROLE_ID: "{local:role_id}" } },
                      },
                    },
                  },
                },
                THEN: {
                  block: {
                    type: "reply",
                    fields: {
                      CONTENT: say(
                        "You do not have permission to do that.",
                        "Vous n'avez pas la permission de faire cela.",
                      ),
                      EPHEMERAL: true,
                    },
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
      title: say("Format leaderboard", "Mettre en forme un classement"),
      description: say(
        "A named helper ready to adapt for a score list and message format.",
        "Un sous-flux prêt à adapter pour une liste de scores et son message.",
      ),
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
}
