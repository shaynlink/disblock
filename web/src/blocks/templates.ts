import {
  roleMenuDefaultLabels,
  templateCatalog,
  type TemplateId,
  type TemplateInfo,
} from "./templateCatalog.ts";

import type { BotCanvas } from "../canvas/canvas.ts";
import type { Locale } from "../i18n/locales.ts";
import { type Say, sayIn } from "../lib/say.ts";

export interface TemplateBlockState {
  type: string;
  x?: number;
  y?: number;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block: TemplateBlockState }>;
  next?: { block: TemplateBlockState };
}

export interface WorkspaceState {
  blocks: {
    languageVersion: number;
    blocks: TemplateBlockState[];
  };
  /** The images its blocks send. */
  disblock_canvases?: BotCanvas[];
}

/** A template with the blocks it adds, built from the values of its setup fields. */
export interface BotTemplate extends TemplateInfo {
  build: (values: Record<string, string>) => WorkspaceState;
}

function fieldValue(values: Record<string, string>, key: string, fallback = ""): string {
  const raw = values[key]?.trim();
  return raw ? raw : fallback;
}

function richEmbed(spec: {
  title: string;
  description: string;
  color: string;
  timestamp?: boolean;
  footer?: string;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}): TemplateBlockState {
  let parts: TemplateBlockState | undefined;
  const partList: TemplateBlockState[] = [];

  for (const field of spec.fields ?? []) {
    partList.push({
      type: "embed_field",
      fields: { NAME: field.name, VALUE: field.value, INLINE: Boolean(field.inline) },
    });
  }
  if (spec.footer) {
    partList.push({
      type: "embed_footer",
      fields: { TEXT: spec.footer, ICON_URL: "" },
    });
  }
  for (let i = partList.length - 1; i >= 0; i -= 1) {
    parts = {
      ...partList[i],
      ...(parts ? { next: { block: parts } } : {}),
    };
  }

  return {
    type: "embed",
    fields: {
      TITLE: spec.title,
      DESCRIPTION: spec.description,
      COLOR: spec.color,
      TIMESTAMP: Boolean(spec.timestamp),
    },
    ...(parts ? { inputs: { PARTS: { block: parts } } } : {}),
  };
}

/** The channel a template's texts mention, replaced by the one its setup asks for. */
const SAMPLE_CHANNEL_ID = "123456789012345678";

function chain(blocks: TemplateBlockState[]): TemplateBlockState {
  let current = blocks[blocks.length - 1];
  for (let i = blocks.length - 2; i >= 0; i -= 1) {
    current = {
      ...blocks[i],
      next: { block: current },
    };
  }
  return current;
}

function slashOption(spec: {
  name: string;
  description: string;
  kind:
    | "string"
    | "integer"
    | "number"
    | "boolean"
    | "user"
    | "channel"
    | "role"
    | "mentionable"
    | "attachment";
  required: boolean;
}): TemplateBlockState {
  return {
    type: "command_option",
    fields: {
      NAME: spec.name,
      DESCRIPTION: spec.description,
      KIND: spec.kind,
      REQUIRED: spec.required,
    },
  };
}

const memberXp: TemplateBlockState = {
  type: "variable_get",
  fields: { SCOPE: "member", NAME: "xp" },
};

function numberValue(num: number): TemplateBlockState {
  return { type: "value_number", fields: { NUM: num } };
}

function textValue(text: string): TemplateBlockState {
  return { type: "value_text", fields: { TEXT: text } };
}

/** Spend 100 XP on a level, then `announce`; below 100 XP, `otherwise`. */
function levelUp(announce: TemplateBlockState, otherwise?: TemplateBlockState): TemplateBlockState {
  return {
    type: "logic_if",
    inputs: {
      CONDITION: {
        block: {
          type: "logic_compare",
          fields: { OP: "greater_or_equal" },
          inputs: { LEFT: { block: memberXp }, RIGHT: { block: numberValue(100) } },
        },
      },
      THEN: {
        block: chain([
          {
            type: "variable_set",
            fields: { SCOPE: "member", NAME: "xp" },
            inputs: {
              VALUE: {
                block: {
                  type: "value_math",
                  fields: { OP: "subtract" },
                  inputs: { LEFT: { block: memberXp }, RIGHT: { block: numberValue(100) } },
                },
              },
            },
          },
          {
            type: "variable_change",
            fields: { SCOPE: "member", NAME: "level" },
            inputs: { BY: { block: numberValue(1) } },
          },
          announce,
        ]),
      },
      ...(otherwise ? { ELSE: { block: otherwise } } : {}),
    },
  };
}

function replyEmbed(embed: TemplateBlockState, ephemeral = false): TemplateBlockState {
  return {
    type: "reply_rich",
    fields: { CONTENT: "", EPHEMERAL: ephemeral },
    inputs: { EMBEDS: { block: embed } },
  };
}

/** `/claim-xp`: 15–30 XP, and a level every 100 XP, told in the reply. */
function claimXpActions(say: Say): TemplateBlockState {
  return chain([
    {
      type: "variable_set",
      fields: { SCOPE: "local", NAME: "gain" },
      inputs: {
        VALUE: {
          block: {
            type: "value_random",
            inputs: { MIN: { block: numberValue(15) }, MAX: { block: numberValue(30) } },
          },
        },
      },
    },
    {
      type: "variable_change",
      fields: { SCOPE: "member", NAME: "xp" },
      inputs: { BY: { block: { type: "variable_get", fields: { SCOPE: "local", NAME: "gain" } } } },
    },
    levelUp(
      replyEmbed(
        richEmbed({
          title: say("Level up! 🎉", "Niveau supérieur ! 🎉"),
          description: say(
            "{user} gained **+{var:gain} XP** and reached **Level {member:level}** ({member:xp}/100 XP).",
            "{user} a gagné **+{var:gain} XP** et atteint le **niveau {member:level}** ({member:xp}/100 XP).",
          ),
          color: "#57F287",
        }),
      ),
      replyEmbed(
        richEmbed({
          title: "+{var:gain} XP",
          description: say(
            "You are at **Level {member:level}** with **{member:xp}/100 XP**.",
            "Vous êtes au **niveau {member:level}** avec **{member:xp}/100 XP**.",
          ),
          color: "#5865F2",
        }),
      ),
    ),
  ]);
}

function rankCommand(say: Say, y: number, description: string): TemplateBlockState {
  return {
    type: "slash_command",
    x: 40,
    y,
    fields: {
      NAME: "rank",
      DESCRIPTION: say("See your current level and XP", "Voir votre niveau et votre XP"),
    },
    inputs: {
      ACTIONS: {
        block: replyEmbed(
          richEmbed({
            title: say("{user.name}'s rank", "Rang de {user.name}"),
            description,
            color: "#5865F2",
            fields: [
              { name: say("Level", "Niveau"), value: "{member:level}", inline: true },
              { name: "XP", value: "{member:xp} / 100", inline: true },
            ],
          }),
        ),
      },
    },
  };
}

/**
 * Levels & XP: reactions earn 5 XP, announced in `channelId`, and
 * `/claim-xp` rolls 15–30 XP; `/rank` shows the card.
 */
function levelsWorkspace(say: Say, channelId: string): WorkspaceState {
  return {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: "reaction_add",
          x: 40,
          y: 40,
          fields: { EMOJI: "", MESSAGE_ID: "" },
          inputs: {
            ACTIONS: {
              block: chain([
                {
                  type: "variable_change",
                  fields: { SCOPE: "member", NAME: "xp" },
                  inputs: { BY: { block: numberValue(5) } },
                },
                levelUp({
                  type: "send_message",
                  fields: {
                    CONTENT: say(
                      "🎉 GG {user}! You just reached **Level {member:level}**!",
                      "🎉 Bravo {user} ! Vous venez d'atteindre le **niveau {member:level}** !",
                    ),
                    CHANNEL_ID: channelId,
                  },
                }),
              ]),
            },
          },
        },
        {
          type: "slash_command",
          x: 40,
          y: 480,
          fields: {
            NAME: "claim-xp",
            DESCRIPTION: say("Earn bonus XP points", "Gagner des points d'XP bonus"),
          },
          inputs: { ACTIONS: { block: claimXpActions(say) } },
        },
        rankCommand(
          say,
          1120,
          say(
            "Keep reacting and claiming XP to climb higher!",
            "Réagissez et réclamez de l'XP pour monter encore !",
          ),
        ),
      ],
    },
  };
}

/**
 * Role-gated `/warn`, `/warnings`, `/unwarn`, `/mute` and `/kick` with a mod log, and with `autoMod`
 * the keyword filter, which needs message events (Starter or above).
 */
function moderationWorkspace(
  say: Say,
  values: Record<string, string>,
  autoMod: boolean,
): WorkspaceState {
  const modRoleId = fieldValue(values, "modRoleId");
  const logChannelId = fieldValue(values, "logChannelId");

  const denyReply: TemplateBlockState = {
    type: "reply",
    fields: {
      CONTENT: say(
        "You need the moderator role to run this command.",
        "Il vous faut le rôle de modérateur pour utiliser cette commande.",
      ),
      EPHEMERAL: true,
    },
  };

  const modGuard = (thenBlock: TemplateBlockState): TemplateBlockState => ({
    type: "logic_if",
    inputs: {
      CONDITION: { block: { type: "has_role", fields: { ROLE_ID: modRoleId } } },
      THEN: { block: thenBlock },
      ELSE: { block: denyReply },
    },
  });

  const memberOption = slashOption({
    name: "member",
    description: say("Target member", "Membre visé"),
    kind: "user",
    required: true,
  });
  const warningCount: TemplateBlockState = {
    type: "warning_count",
    fields: { MEMBER_ID: "{option.member}" },
  };

  const modOptions = chain([
    memberOption,
    slashOption({
      name: "reason",
      description: say("Reason for action", "Raison de l'action"),
      kind: "string",
      required: true,
    }),
  ]);

  const blocks: TemplateBlockState[] = [
    {
      type: "slash_command",
      x: 40,
      y: 40,
      fields: {
        NAME: "warn",
        DESCRIPTION: say(
          "Warn a member, and time them out at the third",
          "Avertir un membre, et l'exclure temporairement au troisième",
        ),
      },
      inputs: {
        OPTIONS: { block: modOptions },
        ACTIONS: {
          block: modGuard(
            chain([
              {
                type: "warn_member",
                fields: { MEMBER_ID: "{option.member}", REASON: "{option.reason}" },
              },
              {
                type: "variable_set",
                fields: { SCOPE: "local", NAME: "warnings" },
                inputs: { VALUE: { block: warningCount } },
              },
              {
                type: "logic_if",
                inputs: {
                  CONDITION: {
                    block: {
                      type: "logic_compare",
                      fields: { OP: "greater_or_equal" },
                      inputs: { LEFT: { block: warningCount }, RIGHT: { block: numberValue(3) } },
                    },
                  },
                  THEN: {
                    block: {
                      type: "timeout_member",
                      fields: {
                        MEMBER_ID: "{option.member}",
                        MINUTES: 60,
                        REASON: say("{var:warnings} warnings", "{var:warnings} avertissements"),
                      },
                    },
                  },
                },
              },
              {
                type: "send_rich_message",
                fields: { CONTENT: "", CHANNEL_ID: logChannelId },
                inputs: {
                  EMBEDS: {
                    block: richEmbed({
                      title: say("Member warned", "Membre averti"),
                      description: say(
                        "A moderator issued a warning.",
                        "Un modérateur a donné un avertissement.",
                      ),
                      color: "#FEE75C",
                      timestamp: true,
                      fields: [
                        { name: say("Member", "Membre"), value: "{option.member}", inline: true },
                        { name: say("Moderator", "Modérateur"), value: "{user}", inline: true },
                        {
                          name: say("Warnings", "Avertissements"),
                          value: "{var:warnings}",
                          inline: true,
                        },
                        { name: say("Reason", "Raison"), value: "{option.reason}", inline: false },
                      ],
                    }),
                  },
                },
              },
              {
                type: "reply",
                fields: {
                  CONTENT: say(
                    "⚠️ Warned {option.member}. Warnings so far: {var:warnings}.",
                    "⚠️ {option.member} a reçu un avertissement. Avertissements jusqu'ici : {var:warnings}.",
                  ),
                  EPHEMERAL: true,
                },
              },
              {
                type: "direct_message_member",
                fields: {
                  MEMBER_ID: "{option.member}",
                  CONTENT: say(
                    "You received a warning: {option.reason}",
                    "Vous avez reçu un avertissement : {option.reason}",
                  ),
                },
              },
            ]),
          ),
        },
      },
    },
    {
      type: "slash_command",
      x: 900,
      y: 40,
      fields: {
        NAME: "warnings",
        DESCRIPTION: say("Show the warnings of a member", "Voir les avertissements d'un membre"),
      },
      inputs: {
        OPTIONS: { block: memberOption },
        ACTIONS: {
          block: modGuard({
            type: "show_pages",
            fields: { TITLE: say("Warnings", "Avertissements"), PER_PAGE: 10, EPHEMERAL: true },
            inputs: {
              LIST: {
                block: {
                  type: "warning_list",
                  fields: { MEMBER_ID: "{option.member}", FORMAT: "lines" },
                },
              },
            },
          }),
        },
      },
    },
    {
      type: "slash_command",
      x: 900,
      y: 820,
      fields: {
        NAME: "unwarn",
        DESCRIPTION: say(
          "Erase a warning from its number",
          "Effacer un avertissement par son numéro",
        ),
      },
      inputs: {
        OPTIONS: {
          block: chain([
            memberOption,
            slashOption({
              name: "number",
              description: say("Number shown by /warnings", "Numéro affiché par /warnings"),
              kind: "integer",
              required: true,
            }),
          ]),
        },
        ACTIONS: {
          block: modGuard(
            chain([
              {
                type: "remove_warning",
                fields: { MEMBER_ID: "{option.member}" },
                inputs: {
                  NUMBER: { block: { type: "value_option", fields: { NAME: "number" } } },
                },
              },
              {
                type: "reply",
                fields: {
                  CONTENT: say(
                    "Erased warning {option.number} of {option.member}.",
                    "Avertissement {option.number} de {option.member} effacé.",
                  ),
                  EPHEMERAL: true,
                },
              },
            ]),
          ),
        },
      },
    },
    {
      type: "slash_command",
      x: 40,
      y: 2080,
      fields: {
        NAME: "mute",
        DESCRIPTION: say("Timeout a member for 10 minutes", "Exclure un membre pendant 10 minutes"),
      },
      inputs: {
        OPTIONS: {
          block: chain([
            slashOption({
              name: "member",
              description: say("Target member", "Membre visé"),
              kind: "user",
              required: true,
            }),
            slashOption({
              name: "reason",
              description: say("Reason for mute", "Raison de l'exclusion temporaire"),
              kind: "string",
              required: true,
            }),
          ]),
        },
        ACTIONS: {
          block: modGuard(
            chain([
              {
                type: "timeout_member",
                fields: {
                  MEMBER_ID: "{option.member}",
                  MINUTES: 10,
                  REASON: "{option.reason}",
                },
              },
              {
                type: "send_rich_message",
                fields: { CONTENT: "", CHANNEL_ID: logChannelId },
                inputs: {
                  EMBEDS: {
                    block: richEmbed({
                      title: say(
                        "Member timed out (10 min)",
                        "Membre exclu temporairement (10 min)",
                      ),
                      description: say(
                        "Communication disabled temporarily.",
                        "Ne peut plus écrire ni parler pour l'instant.",
                      ),
                      color: "#F97316",
                      timestamp: true,
                      fields: [
                        { name: say("Member", "Membre"), value: "{option.member}", inline: true },
                        { name: say("Moderator", "Modérateur"), value: "{user}", inline: true },
                        { name: say("Reason", "Raison"), value: "{option.reason}", inline: false },
                      ],
                    }),
                  },
                },
              },
              {
                type: "reply",
                fields: {
                  CONTENT: say(
                    "🔇 Timed out {option.member} for 10 minutes.",
                    "🔇 {option.member} est exclu pendant 10 minutes.",
                  ),
                  EPHEMERAL: true,
                },
              },
            ]),
          ),
        },
      },
    },
    {
      type: "slash_command",
      x: 900,
      y: 2080,
      fields: {
        NAME: "kick",
        DESCRIPTION: say("Kick a member from the server", "Expulser un membre du serveur"),
      },
      inputs: {
        OPTIONS: {
          block: chain([
            slashOption({
              name: "member",
              description: say("Target member", "Membre visé"),
              kind: "user",
              required: true,
            }),
            slashOption({
              name: "reason",
              description: say("Reason for kick", "Raison de l'expulsion"),
              kind: "string",
              required: true,
            }),
          ]),
        },
        ACTIONS: {
          block: modGuard(
            chain([
              {
                type: "kick_member",
                fields: {
                  MEMBER_ID: "{option.member}",
                  REASON: "{option.reason}",
                },
              },
              {
                type: "send_rich_message",
                fields: { CONTENT: "", CHANNEL_ID: logChannelId },
                inputs: {
                  EMBEDS: {
                    block: richEmbed({
                      title: say("Member kicked", "Membre expulsé"),
                      description: say("Removed from the server.", "Retiré du serveur."),
                      color: "#ED4245",
                      timestamp: true,
                      fields: [
                        { name: say("Member", "Membre"), value: "{option.member}", inline: true },
                        { name: say("Moderator", "Modérateur"), value: "{user}", inline: true },
                        { name: say("Reason", "Raison"), value: "{option.reason}", inline: false },
                      ],
                    }),
                  },
                },
              },
              {
                type: "reply",
                fields: {
                  CONTENT: say("👢 Kicked {option.member}.", "👢 {option.member} a été expulsé."),
                  EPHEMERAL: true,
                },
              },
            ]),
          ),
        },
      },
    },
  ];
  if (autoMod) {
    const blockedWord = fieldValue(values, "blockedWord", "spamlink");
    blocks.push({
      type: "message_contains",
      x: 40,
      y: 3700,
      fields: { PATTERN: blockedWord, CASE_SENSITIVE: false },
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
                      block: { type: "has_role", fields: { ROLE_ID: modRoleId } },
                    },
                  },
                },
              },
              THEN: {
                block: chain([
                  { type: "delete_triggering_message" },
                  {
                    type: "direct_message_member",
                    fields: {
                      MEMBER_ID: "{user.id}",
                      CONTENT: say(
                        "Your message in {channel} was removed by auto-moderation.",
                        "Votre message dans {channel} a été supprimé par la modération automatique.",
                      ),
                    },
                  },
                  {
                    type: "send_rich_message",
                    fields: { CONTENT: "", CHANNEL_ID: logChannelId },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: say(
                            "Auto-mod deleted message",
                            "Message supprimé automatiquement",
                          ),
                          description: say(
                            "Filtered phrase detected in {channel}.",
                            "Expression filtrée repérée dans {channel}.",
                          ),
                          color: "#ED4245",
                          timestamp: true,
                          fields: [
                            { name: say("Author", "Auteur"), value: "{user}", inline: true },
                          ],
                        }),
                      },
                    },
                  },
                ]),
              },
            },
          },
        },
      },
    });
  }

  return {
    blocks: {
      languageVersion: 0,
      blocks,
    },
  };
}

const TEMPLATE_BUILDS: Record<
  TemplateId,
  (values: Record<string, string>, say: Say) => WorkspaceState
> = {
  welcome(values, say) {
    const channelId = fieldValue(values, "channelId");
    const roleId = fieldValue(values, "roleId");
    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            x: 40,
            y: 40,
            inputs: {
              ACTIONS: {
                block: chain([
                  { type: "add_role", fields: { ROLE_ID: roleId } },
                  {
                    type: "variable_change",
                    fields: { SCOPE: "server", NAME: "member_joins" },
                    inputs: { BY: { block: { type: "value_number", fields: { NUM: 1 } } } },
                  },
                  {
                    type: "send_rich_message",
                    fields: {
                      CONTENT: say("Welcome {user}!", "Bienvenue {user} !"),
                      CHANNEL_ID: channelId,
                    },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: say("Welcome {user.name}!", "Bienvenue {user.name} !"),
                          description: say(
                            "Glad to have you here, {user}. You are member #{server:member_joins}.",
                            "Ravi de vous voir ici, {user}. Vous êtes l'arrivée n° {server:member_joins}.",
                          ),
                          color: "#57F287",
                          footer: say("User ID: {user.id}", "ID de l'utilisateur : {user.id}"),
                          timestamp: true,
                        }),
                      },
                    },
                  },
                ]),
              },
            },
          },
          {
            type: "member_leave",
            x: 40,
            y: 420,
            inputs: {
              ACTIONS: {
                block: {
                  type: "send_rich_message",
                  fields: { CONTENT: "", CHANNEL_ID: channelId },
                  inputs: {
                    EMBEDS: {
                      block: richEmbed({
                        title: say(
                          "{user.name} left the server",
                          "{user.name} a quitté le serveur",
                        ),
                        description: say("See you next time!", "À la prochaine !"),
                        color: "#99AAB5",
                        footer: say("User ID: {user.id}", "ID de l'utilisateur : {user.id}"),
                        timestamp: true,
                      }),
                    },
                  },
                },
              },
            },
          },
        ],
      },
    };
  },
  verification_gate(values, say): WorkspaceState {
    const roleId = fieldValue(values, "roleId");
    const rules = fieldValue(
      values,
      "rules",
      say(
        "Be kind. No spam. Keep it on topic.",
        "Soyez bienveillants. Pas de spam. Restez dans le sujet.",
      ),
    );
    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: {
              NAME: "verify-panel",
              DESCRIPTION: say(
                "Post the rules and the verification button",
                "Publier le règlement et le bouton de vérification",
              ),
              PERMISSION: "MANAGE_GUILD",
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply_rich",
                  fields: { CONTENT: "", EPHEMERAL: false },
                  inputs: {
                    EMBEDS: {
                      block: richEmbed({
                        title: say(
                          "Welcome! Please read the rules",
                          "Bienvenue ! Merci de lire le règlement",
                        ),
                        description: say(
                          "{rules}\n\nClick **I accept** to join the conversation.",
                          "{rules}\n\nCliquez sur **J'accepte** pour rejoindre la conversation.",
                          { rules },
                        ),
                        color: "#57F287",
                      }),
                    },
                    COMPONENTS: {
                      block: {
                        type: "component_button",
                        fields: {
                          LABEL: say("I accept", "J'accepte"),
                          STYLE: "success",
                          ID: "verify_accept",
                          EMOJI: "✅",
                          DISABLED: false,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type: "button_click",
            x: 40,
            y: 460,
            fields: { ID: "verify_accept" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "logic_if",
                  inputs: {
                    CONDITION: { block: { type: "has_role", fields: { ROLE_ID: roleId } } },
                    THEN: {
                      block: {
                        type: "reply",
                        fields: {
                          CONTENT: say(
                            "You are already verified.",
                            "Votre vérification est déjà faite.",
                          ),
                          EPHEMERAL: true,
                        },
                      },
                    },
                    ELSE: {
                      block: chain([
                        { type: "add_role", fields: { ROLE_ID: roleId } },
                        {
                          type: "variable_change",
                          fields: { SCOPE: "server", NAME: "verified_members" },
                          inputs: { BY: { block: numberValue(1) } },
                        },
                        {
                          type: "reply",
                          fields: {
                            CONTENT: say(
                              "🎉 Welcome, {user}! You are verified member #{server:verified_members}.",
                              "🎉 Bienvenue, {user} ! Vous êtes le membre vérifié n° {server:verified_members}.",
                            ),
                            EPHEMERAL: true,
                          },
                        },
                      ]),
                    },
                  },
                },
              },
            },
          },
        ],
      },
    };
  },
  levels(values, say) {
    return levelsWorkspace(say, fieldValue(values, "channelId"));
  },
  command_levels(_values, say) {
    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: {
              NAME: "claim-xp",
              DESCRIPTION: say("Earn XP once an hour", "Gagner de l'XP une fois par heure"),
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_cooldown",
                  fields: { SCOPE: "member", NAME: "claim_xp" },
                  inputs: {
                    SECONDS: { block: numberValue(3600) },
                    ON_COOLDOWN: {
                      block: {
                        type: "reply",
                        fields: {
                          CONTENT: say(
                            "⏳ You can claim XP again {cooldown.until}.",
                            "⏳ Vous pourrez réclamer de l'XP {cooldown.until}.",
                          ),
                          EPHEMERAL: true,
                        },
                        next: { block: { type: "flow_stop" } },
                      },
                    },
                  },
                  next: { block: claimXpActions(say) },
                },
              },
            },
          },
          rankCommand(
            say,
            720,
            say(
              "Claim XP with `/claim-xp` every hour to climb higher!",
              "Réclamez de l'XP avec `/claim-xp` chaque heure pour monter encore !",
            ),
          ),
        ],
      },
    };
  },
  reaction_roles(values, say) {
    const roleId = fieldValue(values, "roleId");
    const emoji = fieldValue(values, "emoji", "🔔");
    const messageId = fieldValue(values, "messageId");

    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: {
              NAME: "roles-panel",
              DESCRIPTION: say(
                "Post the reaction roles panel",
                "Publier le panneau des rôles par réaction",
              ),
              PERMISSION: "MANAGE_ROLES",
            },
            inputs: {
              ACTIONS: {
                block: chain([
                  {
                    type: "reply_rich",
                    fields: { CONTENT: "", EPHEMERAL: false },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: say("Choose your roles", "Choisissez vos rôles"),
                          description: say(
                            "React with {emoji} below to receive the role, and remove your reaction to opt out.",
                            "Réagissez avec {emoji} ci-dessous pour recevoir le rôle, et retirez votre réaction pour l'enlever.",
                            { emoji },
                          ),
                          color: "#5865F2",
                        }),
                      },
                    },
                  },
                ]),
              },
            },
          },
          {
            type: "reaction_add",
            x: 40,
            y: 340,
            fields: { EMOJI: emoji, MESSAGE_ID: messageId },
            inputs: {
              ACTIONS: {
                block: { type: "add_role", fields: { ROLE_ID: roleId } },
              },
            },
          },
          {
            type: "reaction_remove",
            x: 40,
            y: 540,
            fields: { EMOJI: emoji, MESSAGE_ID: messageId },
            inputs: {
              ACTIONS: {
                block: { type: "remove_role", fields: { ROLE_ID: roleId } },
              },
            },
          },
        ],
      },
    };
  },
  role_menu(values, say) {
    const roles = roleMenuDefaultLabels(say).map((fallback, index) => ({
      id: fieldValue(values, `role${index + 1}`),
      label: fieldValue(values, `role${index + 1}Label`, fallback),
    }));
    // `has role` needs the role's ID itself, so each role gets its own branch.
    const toggles = roles.map((role): TemplateBlockState => ({
      type: "logic_if",
      inputs: {
        CONDITION: {
          block: {
            type: "logic_compare",
            fields: { OP: "equal" },
            inputs: {
              LEFT: { block: { type: "value_selected" } },
              RIGHT: { block: textValue(role.id) },
            },
          },
        },
        THEN: {
          block: {
            type: "logic_if",
            inputs: {
              CONDITION: { block: { type: "has_role", fields: { ROLE_ID: role.id } } },
              THEN: {
                block: chain([
                  { type: "remove_role", fields: { ROLE_ID: role.id } },
                  {
                    type: "reply",
                    fields: {
                      CONTENT: say("Removed **{label}**.", "**{label}** retiré.", {
                        label: role.label,
                      }),
                      EPHEMERAL: true,
                    },
                  },
                ]),
              },
              ELSE: {
                block: chain([
                  { type: "add_role", fields: { ROLE_ID: role.id } },
                  {
                    type: "reply",
                    fields: {
                      CONTENT: say(
                        "✅ You now have **{label}**.",
                        "✅ Vous avez maintenant **{label}**.",
                        { label: role.label },
                      ),
                      EPHEMERAL: true,
                    },
                  },
                ]),
              },
            },
          },
        },
      },
    }));

    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: {
              NAME: "roles-panel",
              DESCRIPTION: say("Post the role menu", "Publier le menu de rôles"),
              PERMISSION: "MANAGE_ROLES",
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply_rich",
                  fields: { CONTENT: "", EPHEMERAL: false },
                  inputs: {
                    EMBEDS: {
                      block: richEmbed({
                        title: say("Choose your roles", "Choisissez vos rôles"),
                        description: say(
                          "Pick a role below to get it. Pick it again to remove it.",
                          "Choisissez un rôle ci-dessous pour le recevoir. Choisissez-le encore pour le retirer.",
                        ),
                        color: "#5865F2",
                      }),
                    },
                    COMPONENTS: {
                      block: {
                        type: "component_select_menu",
                        fields: {
                          ID: "role_menu",
                          PLACEHOLDER: say("Pick a role…", "Choisissez un rôle…"),
                          MIN: 1,
                          MAX: 1,
                          DISABLED: false,
                        },
                        inputs: {
                          OPTIONS: {
                            block: chain(
                              roles.map((role) => ({
                                type: "select_option",
                                fields: {
                                  LABEL: role.label,
                                  VALUE: role.id,
                                  DESCRIPTION: "",
                                  EMOJI: "",
                                  DEFAULT: false,
                                },
                              })),
                            ),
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
            type: "select_menu_trigger",
            x: 40,
            y: 520,
            fields: { ID: "role_menu" },
            inputs: { ACTIONS: { block: chain(toggles) } },
          },
        ],
      },
    };
  },
  moderation(values, say) {
    return moderationWorkspace(say, values, true);
  },
  moderation_commands(values, say) {
    return moderationWorkspace(say, values, false);
  },
  tickets(values, say) {
    const staffChannelId = fieldValue(values, "staffChannelId");
    const staffRoleId = fieldValue(values, "staffRoleId");

    const closeButton: TemplateBlockState = {
      type: "component_button",
      fields: {
        LABEL: say("Close", "Fermer"),
        STYLE: "danger",
        ID: "ticket_close",
        EMOJI: "🔒",
        DISABLED: false,
      },
    };

    const claimButton: TemplateBlockState = {
      type: "component_button",
      fields: {
        LABEL: say("Claim", "Prendre en charge"),
        STYLE: "success",
        ID: "ticket_claim",
        EMOJI: "🙋",
        DISABLED: false,
      },
      next: { block: closeButton },
    };

    const staffOnly = (thenBlock: TemplateBlockState, denied: string): TemplateBlockState => ({
      type: "logic_if",
      inputs: {
        CONDITION: { block: { type: "has_role", fields: { ROLE_ID: staffRoleId } } },
        THEN: { block: thenBlock },
        ELSE: {
          block: { type: "reply", fields: { CONTENT: denied, EPHEMERAL: true } },
        },
      },
    });

    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: {
              NAME: "ticket-panel",
              DESCRIPTION: say(
                "Post the support ticket menu",
                "Publier le menu des tickets de support",
              ),
            },
            inputs: {
              ACTIONS: {
                block: staffOnly(
                  {
                    type: "reply_rich",
                    fields: { CONTENT: "", EPHEMERAL: false },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: say(
                            "Need help? Open a support ticket",
                            "Besoin d'aide ? Ouvrez un ticket",
                          ),
                          description: say(
                            "Pick the topic that best matches your issue below. A staff member will follow up with you.",
                            "Choisissez le sujet qui correspond le mieux à votre demande. Un membre de l'équipe vous répondra.",
                          ),
                          color: "#5865F2",
                        }),
                      },
                      COMPONENTS: {
                        block: {
                          type: "component_select_menu",
                          fields: {
                            ID: "ticket_topic",
                            PLACEHOLDER: say("Select a ticket topic…", "Choisissez un sujet…"),
                            MIN: 1,
                            MAX: 1,
                            DISABLED: false,
                          },
                          inputs: {
                            OPTIONS: {
                              block: chain([
                                {
                                  type: "select_option",
                                  fields: {
                                    LABEL: say("General help", "Aide générale"),
                                    VALUE: "general",
                                    DESCRIPTION: say(
                                      "Questions about the server",
                                      "Questions sur le serveur",
                                    ),
                                    EMOJI: "💬",
                                    DEFAULT: false,
                                  },
                                },
                                {
                                  type: "select_option",
                                  fields: {
                                    LABEL: say("Account & roles", "Compte et rôles"),
                                    VALUE: "account",
                                    DESCRIPTION: say(
                                      "Permissions or verification issues",
                                      "Problèmes de permissions ou de vérification",
                                    ),
                                    EMOJI: "🛡️",
                                    DEFAULT: false,
                                  },
                                },
                                {
                                  type: "select_option",
                                  fields: {
                                    LABEL: say("Report an issue", "Signaler un problème"),
                                    VALUE: "report",
                                    DESCRIPTION: say(
                                      "Report a bug or member problem",
                                      "Signaler un bug ou un problème avec un membre",
                                    ),
                                    EMOJI: "🚨",
                                    DEFAULT: false,
                                  },
                                },
                              ]),
                            },
                          },
                        },
                      },
                    },
                  },
                  say(
                    "Only staff members can post the ticket panel.",
                    "Seule l'équipe peut publier le panneau des tickets.",
                  ),
                ),
              },
            },
          },
          {
            type: "select_menu_trigger",
            x: 40,
            y: 620,
            fields: { ID: "ticket_topic" },
            inputs: {
              ACTIONS: {
                block: chain([
                  {
                    type: "variable_change",
                    fields: { SCOPE: "server", NAME: "ticket_count" },
                    inputs: { BY: { block: { type: "value_number", fields: { NUM: 1 } } } },
                  },
                  {
                    type: "send_rich_message",
                    fields: { CONTENT: "", CHANNEL_ID: staffChannelId },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: say(
                            "Ticket #{server:ticket_count} — {selected}",
                            "Ticket n° {server:ticket_count} — {selected}",
                          ),
                          description: say(
                            "Submitted by {user} (`{user.name}`).",
                            "Envoyé par {user} (`{user.name}`).",
                          ),
                          color: "#5865F2",
                          footer: say("User ID: {user.id}", "ID de l'utilisateur : {user.id}"),
                          timestamp: true,
                        }),
                      },
                      COMPONENTS: { block: claimButton },
                    },
                  },
                  {
                    type: "reply",
                    fields: {
                      CONTENT: say(
                        "🎫 Ticket #{server:ticket_count} ({selected}) opened! Our staff team has been notified.",
                        "🎫 Ticket n° {server:ticket_count} ({selected}) ouvert ! L'équipe est prévenue.",
                      ),
                      EPHEMERAL: true,
                    },
                  },
                ]),
              },
            },
          },
          {
            type: "button_click",
            x: 40,
            y: 1120,
            fields: { ID: "ticket_claim" },
            inputs: {
              ACTIONS: {
                block: staffOnly(
                  {
                    type: "update_message",
                    fields: { CONTENT: "" },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: say("Ticket claimed", "Ticket pris en charge"),
                          description: say("Being handled by {user}.", "Suivi par {user}."),
                          color: "#FEE75C",
                          timestamp: true,
                        }),
                      },
                      COMPONENTS: { block: closeButton },
                    },
                  },
                  say(
                    "Only staff members can claim tickets.",
                    "Seule l'équipe peut prendre en charge les tickets.",
                  ),
                ),
              },
            },
          },
          {
            type: "button_click",
            x: 40,
            y: 1520,
            fields: { ID: "ticket_close" },
            inputs: {
              ACTIONS: {
                block: staffOnly(
                  {
                    type: "update_message",
                    fields: { CONTENT: "" },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: say("Ticket closed", "Ticket fermé"),
                          description: say(
                            "Marked resolved and closed by {user}.",
                            "Résolu et fermé par {user}.",
                          ),
                          color: "#57F287",
                          timestamp: true,
                        }),
                      },
                    },
                  },
                  say(
                    "Only staff members can close tickets.",
                    "Seule l'équipe peut fermer les tickets.",
                  ),
                ),
              },
            },
          },
        ],
      },
    };
  },
  dynamic_tickets: (values, say) => {
    const categoryId = fieldValue(values, "categoryId", "");
    const staffRoleId = fieldValue(values, "staffRoleId", "123456789012345679");
    const botRoleId = fieldValue(values, "botRoleId");

    const ticketAccess = (
      targetKind: "role" | "member",
      targetId: string,
      preset: "allow_view_send" | "deny_view",
    ): TemplateBlockState => ({
      type: "set_channel_permission",
      fields: {
        CHANNEL_ID: "{created.channel.id}",
        TARGET_KIND: targetKind,
        TARGET_ID: targetId,
        PRESET: preset,
      },
    });

    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: {
              NAME: "ticket",
              DESCRIPTION: say(
                "Create a private support ticket channel",
                "Créer un salon de support privé",
              ),
            },
            inputs: {
              ACTIONS: {
                block: chain([
                  {
                    type: "create_channel",
                    fields: {
                      KIND: "text",
                      NAME: "ticket-{user.name}",
                      CATEGORY_ID: categoryId,
                      TOPIC: say("Support ticket for {user}", "Ticket de support de {user}"),
                      SLOWMODE_SECONDS: 5,
                    },
                  },
                  // The bot comes first: hiding the channel from @everyone hides it from the bot too.
                  ticketAccess("role", botRoleId, "allow_view_send"),
                  // The ID of the @everyone role is the server's.
                  ticketAccess("role", "{server.id}", "deny_view"),
                  ticketAccess("member", "{user.id}", "allow_view_send"),
                  ticketAccess("role", staffRoleId, "allow_view_send"),
                  {
                    type: "send_rich_message",
                    fields: {
                      CHANNEL_ID: "{created.channel.id}",
                      CONTENT: "{user}",
                      REPLY_TO: "",
                    },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: say("Support ticket opened", "Ticket de support ouvert"),
                          description: say(
                            "Describe your issue here and a staff member will reply soon.",
                            "Décrivez votre problème ici et un membre de l'équipe vous répondra bientôt.",
                          ),
                          color: "#5865F2",
                          timestamp: true,
                        }),
                      },
                      COMPONENTS: {
                        block: {
                          type: "component_button",
                          fields: {
                            ID: "dyn_ticket_close",
                            LABEL: say("Close & delete channel", "Fermer et supprimer le salon"),
                            EMOJI: "🔒",
                            STYLE: "danger",
                            DISABLED: false,
                          },
                        },
                      },
                    },
                  },
                  {
                    type: "reply",
                    fields: {
                      CONTENT: say(
                        "Created {created.channel} for you!",
                        "{created.channel} a été créé pour vous !",
                      ),
                      EPHEMERAL: true,
                    },
                  },
                ]),
              },
            },
          },
          {
            type: "button_click",
            x: 40,
            y: 520,
            fields: { ID: "dyn_ticket_close" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "delete_channel",
                  fields: {
                    CHANNEL_ID: "{channel.id}",
                    REASON: say("Ticket closed by {user.name}", "Ticket fermé par {user.name}"),
                  },
                },
              },
            },
          },
        ],
      },
    };
  },
  disblock_faq: (values, say) => {
    const docsUrl = fieldValue(values, "docsUrl", "https://disblock.org/docs/getting-started");
    const docsUrlFr = fieldValue(
      values,
      "docsUrlFr",
      "https://disblock.org/fr/docs/getting-started",
    );
    const statusUrl = fieldValue(values, "statusUrl", "https://disblock.betteruptime.com/");
    const reportChannelId = fieldValue(values, "reportChannelId");
    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: {
              NAME: "help",
              DESCRIPTION: say(
                "Find Disblock help and the community support channels",
                "Trouver l'aide de Disblock et les salons de support",
              ),
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: {
                    CONTENT: say(
                      "Need help with Disblock? Start with the docs: English {docsUrl} · Français {docsUrlFr}\nCheck service health: {statusUrl}\nTo report a bug, use <#{reportChannelId}> or run /report.",
                      "Besoin d'aide avec Disblock ? Commencez par la documentation : français {docsUrlFr} · anglais {docsUrl}\nÉtat du service : {statusUrl}\nPour signaler un bug, utilisez <#{reportChannelId}> ou /report.",
                      { docsUrl, docsUrlFr, statusUrl, reportChannelId },
                    ),
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
          {
            type: "slash_command",
            x: 40,
            y: 250,
            fields: {
              NAME: "docs",
              DESCRIPTION: say(
                "Open the Disblock documentation in English or French",
                "Ouvrir la documentation de Disblock en français ou en anglais",
              ),
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: {
                    CONTENT: say(
                      "Documentation: English {docsUrl} · Français {docsUrlFr}",
                      "Documentation : français {docsUrlFr} · anglais {docsUrl}",
                      { docsUrl, docsUrlFr },
                    ),
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
          {
            type: "slash_command",
            x: 40,
            y: 460,
            fields: {
              NAME: "status",
              DESCRIPTION: say(
                "Check the current Disblock service status",
                "Vérifier l'état du service Disblock",
              ),
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: {
                    CONTENT: say("Disblock status: {statusUrl}", "État de Disblock : {statusUrl}", {
                      statusUrl,
                    }),
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
          {
            type: "slash_command",
            x: 40,
            y: 670,
            fields: {
              NAME: "report",
              DESCRIPTION: say(
                "Find the channel for bug reports and product feedback",
                "Trouver le salon des rapports de bugs et des retours",
              ),
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: {
                    CONTENT: say(
                      "Please post the details in <#{reportChannelId}>. Include what you expected, what happened, and a screenshot or link when possible.",
                      "Écrivez les détails dans <#{reportChannelId}>. Précisez ce que vous attendiez, ce qui s'est passé, avec une capture ou un lien si possible.",
                      { reportChannelId },
                    ),
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
        ],
      },
    };
  },
  automod_shield: (values, say) => {
    const blockedWords = fieldValue(
      values,
      "blockedWords",
      say("free nitro, scam link", "nitro gratuit, lien d'arnaque"),
    );
    const alertChannelId = fieldValue(values, "alertChannelId", "123456789012345678");

    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "setup-automod",
          DESCRIPTION: say(
            "Create keyword AutoMod filter",
            "Créer un filtre AutoMod par mots-clés",
          ),
          PERMISSION: "MANAGE_GUILD",
        },
        inputs: {
          ACTIONS: {
            block: {
              type: "create_automod_rule",
              fields: {
                NAME: say("Scam Filter", "Filtre anti-arnaque"),
                KEYWORDS: blockedWords,
                CUSTOM_MESSAGE: say(
                  "This phrase is blocked by server AutoMod.",
                  "Cette expression est bloquée par l'AutoMod du serveur.",
                ),
                ALERT_CHANNEL_ID: alertChannelId,
              },
              next: {
                block: {
                  type: "reply",
                  fields: {
                    CONTENT: say("AutoMod keyword rule installed!", "Règle AutoMod installée !"),
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
        },
      },
      {
        type: "automod_execution",
        x: 40,
        y: 280,
        fields: { RULE_ID: "" },
        inputs: {
          ACTIONS: {
            block: {
              type: "send_message",
              fields: {
                CHANNEL_ID: alertChannelId,
                CONTENT: say(
                  "AutoMod rule {automod.rule_id} flagged {user}: {automod.keyword}",
                  "La règle AutoMod {automod.rule_id} a signalé {user} : {automod.keyword}",
                ),
              },
            },
          },
        },
      },
      {
        type: "slash_command",
        x: 40,
        y: 460,
        fields: {
          NAME: "vckick",
          DESCRIPTION: say("Disconnect a member from voice", "Déconnecter un membre du vocal"),
          PERMISSION: "MODERATE_MEMBERS",
        },
        inputs: {
          OPTIONS: {
            block: {
              type: "command_option",
              fields: {
                NAME: "member",
                KIND: "user",
                DESCRIPTION: say("Member to disconnect", "Membre à déconnecter"),
                REQUIRED: true,
              },
            },
          },
          ACTIONS: {
            block: {
              type: "moderate_voice",
              fields: {
                ACTION: "disconnect",
                MEMBER_ID: "{option.member}",
                CHANNEL_ID: "",
                REASON: say("Disconnected by {user.name}", "Déconnexion par {user.name}"),
              },
              next: {
                block: {
                  type: "reply",
                  fields: {
                    CONTENT: say(
                      "Disconnected {option.member} from voice.",
                      "{option.member} a été déconnecté du vocal.",
                    ),
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
        },
      },
    ];

    return {
      blocks: {
        languageVersion: 0,
        blocks,
      },
    };
  },
  event_invites: (values, say) => {
    const inviteChannelId = fieldValue(values, "inviteChannelId", "123456789012345678");
    const logChannelId = fieldValue(values, "logChannelId", "123456789012345679");

    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "announce-event",
          DESCRIPTION: say(
            "Schedule a community event",
            "Programmer un événement pour la communauté",
          ),
          PERMISSION: "MANAGE_GUILD",
        },
        inputs: {
          OPTIONS: {
            block: {
              type: "command_option",
              fields: {
                NAME: "title",
                KIND: "string",
                DESCRIPTION: say("Event title", "Titre de l'événement"),
                REQUIRED: true,
              },
            },
          },
          ACTIONS: {
            block: {
              type: "create_scheduled_event",
              fields: {
                NAME: "{option.title}",
                LOCATION: say("Discord Stage", "Conférence Discord"),
                STARTS_IN_MINUTES: 60,
                DURATION_MINUTES: 90,
                DESCRIPTION: say("Hosted by {user}", "Organisé par {user}"),
                REASON: "",
              },
              next: {
                block: {
                  type: "create_invite",
                  fields: {
                    CHANNEL_ID: inviteChannelId,
                    MAX_AGE_SECONDS: 86400,
                    MAX_USES: 0,
                    TEMPORARY: false,
                    REASON: "",
                  },
                  next: {
                    block: {
                      type: "send_message",
                      fields: {
                        CHANNEL_ID: logChannelId,
                        CONTENT: say(
                          "New event **{option.title}** (ID `{created.event.id}`) — Join: {created.invite.url}",
                          "Nouvel événement **{option.title}** (ID `{created.event.id}`). Pour participer : {created.invite.url}",
                        ),
                      },
                      next: {
                        block: {
                          type: "reply",
                          fields: {
                            CONTENT: say(
                              "Event scheduled and invite posted!",
                              "Événement programmé et invitation publiée !",
                            ),
                            EPHEMERAL: true,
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
        type: "invite_delete",
        x: 40,
        y: 500,
        inputs: {
          ACTIONS: {
            block: {
              type: "send_message",
              fields: {
                CHANNEL_ID: logChannelId,
                CONTENT: say(
                  "Invite `{invite.code}` in {channel} was deleted.",
                  "L'invitation `{invite.code}` dans {channel} a été supprimée.",
                ),
              },
            },
          },
        },
      },
    ];

    return {
      blocks: {
        languageVersion: 0,
        blocks,
      },
    };
  },
  webhook_audit_relay: (values, say) => {
    const logChannelId = fieldValue(values, "logChannelId", "123456789012345678");
    const webhookId = fieldValue(values, "webhookId", "123456789012345688");
    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "setup-audit-webhook",
          DESCRIPTION: say("Create an audit relay webhook", "Créer un webhook de relais d'audit"),
          PERMISSION: "MANAGE_GUILD",
        },
        inputs: {
          ACTIONS: {
            block: {
              type: "create_webhook",
              fields: {
                NAME: say("Disblock Audit", "Audit Disblock"),
                CHANNEL_ID: logChannelId,
                REASON: say("Audit relay setup", "Installation du relais d'audit"),
              },
              next: {
                block: {
                  type: "execute_webhook",
                  fields: {
                    WEBHOOK_ID: "{created.webhook.id}",
                    USERNAME: say("Audit Relay", "Relais d'audit"),
                    AVATAR_URL: "",
                    CONTENT: say(
                      "Webhook ready! ID: `{created.webhook.id}`",
                      "Webhook prêt ! ID : `{created.webhook.id}`",
                    ),
                  },
                  next: {
                    block: {
                      type: "reply",
                      fields: {
                        CONTENT: say(
                          "Created audit webhook `{created.webhook.id}`.",
                          "Webhook d'audit `{created.webhook.id}` créé.",
                        ),
                        EPHEMERAL: true,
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
        type: "audit_log_entry_create",
        x: 40,
        y: 450,
        inputs: {
          ACTIONS: {
            block: {
              type: "execute_webhook",
              fields: {
                WEBHOOK_ID: webhookId,
                USERNAME: say("Audit Log", "Journal d'audit"),
                AVATAR_URL: "",
                CONTENT: "",
              },
              inputs: {
                EMBEDS: {
                  block: richEmbed({
                    title: say("Audit Entry: {audit.action}", "Entrée du journal : {audit.action}"),
                    description: say(
                      "Target `{audit.target_id}` by {user}\nReason: {audit.reason}",
                      "Cible `{audit.target_id}` par {user}\nRaison : {audit.reason}",
                    ),
                    color: "#ef4444",
                  }),
                },
              },
            },
          },
        },
      },
      {
        type: "webhooks_update",
        x: 40,
        y: 800,
        inputs: {
          ACTIONS: {
            block: {
              type: "send_message",
              fields: {
                CHANNEL_ID: logChannelId,
                CONTENT: say(
                  "Webhooks were modified in {channel} (`{channel.id}`).",
                  "Les webhooks de {channel} (`{channel.id}`) ont été modifiés.",
                ),
              },
            },
          },
        },
      },
    ];

    return {
      blocks: {
        languageVersion: 0,
        blocks,
      },
    };
  },
  stage_host_manager: (values, say) => {
    const stageChannelId = fieldValue(values, "stageChannelId", "123456789012345678");
    const announceChannelId = fieldValue(values, "announceChannelId", "123456789012345679");
    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "stage-start",
          DESCRIPTION: say("Start a live Stage session", "Démarrer une conférence en direct"),
          PERMISSION: "MANAGE_CHANNELS",
        },
        inputs: {
          OPTIONS: {
            block: {
              type: "command_option",
              fields: {
                NAME: "topic",
                DESCRIPTION: say("Topic for the Stage session", "Sujet de la conférence"),
                KIND: "string",
                REQUIRED: true,
              },
            },
          },
          ACTIONS: {
            block: {
              type: "trigger_typing",
              fields: { CHANNEL_ID: announceChannelId },
              next: {
                block: {
                  type: "create_stage_instance",
                  fields: {
                    CHANNEL_ID: stageChannelId,
                    TOPIC: "{option.topic}",
                    REASON: say(
                      "Stage started via /stage-start",
                      "Conférence démarrée avec /stage-start",
                    ),
                  },
                  next: {
                    block: {
                      type: "update_channel",
                      fields: {
                        CHANNEL_ID: announceChannelId,
                        NAME: "",
                        TOPIC: say(
                          "Live Stage: {option.topic}",
                          "Conférence en direct : {option.topic}",
                        ),
                        SLOWMODE_MODE: "set",
                        SLOWMODE_SECONDS: 5,
                        REASON: say("Stage companion slowmode", "Mode lent pendant la conférence"),
                      },
                      next: {
                        block: {
                          type: "reply",
                          fields: {
                            CONTENT: say(
                              "Stage started: **{option.topic}**",
                              "Conférence démarrée : **{option.topic}**",
                            ),
                            EPHEMERAL: true,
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
        type: "slash_command",
        x: 40,
        y: 510,
        fields: {
          NAME: "stage-end",
          DESCRIPTION: say("End the active Stage session", "Terminer la conférence en cours"),
          PERMISSION: "MANAGE_CHANNELS",
        },
        inputs: {
          ACTIONS: {
            block: {
              type: "delete_stage_instance",
              fields: {
                CHANNEL_ID: stageChannelId,
                REASON: say("Stage ended via /stage-end", "Conférence terminée avec /stage-end"),
              },
              next: {
                block: {
                  type: "update_channel",
                  fields: {
                    CHANNEL_ID: announceChannelId,
                    NAME: "",
                    TOPIC: say("General Stage Chat", "Discussion générale de la conférence"),
                    SLOWMODE_MODE: "set",
                    SLOWMODE_SECONDS: 0,
                    REASON: say("Stage companion reset", "Retour à la normale après la conférence"),
                  },
                  next: {
                    block: {
                      type: "reply",
                      fields: {
                        CONTENT: say(
                          "Stage ended and slowmode reset.",
                          "Conférence terminée et mode lent retiré.",
                        ),
                        EPHEMERAL: true,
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
        type: "stage_instance_event",
        x: 40,
        y: 860,
        fields: { KIND: "create" },
        inputs: {
          ACTIONS: {
            block: {
              type: "send_rich_message",
              fields: { CHANNEL_ID: announceChannelId, CONTENT: "", REPLY_TO: "" },
              inputs: {
                EMBEDS: {
                  block: richEmbed({
                    title: say("Live Stage Started", "Conférence démarrée"),
                    description: say(
                      "**{stage.topic}** is now live in {channel}!",
                      "**{stage.topic}** est en direct dans {channel} !",
                    ),
                    color: "#22c55e",
                  }),
                },
              },
            },
          },
        },
      },
    ];

    return {
      blocks: {
        languageVersion: 0,
        blocks,
      },
    };
  },
  smart_drop_formatter: (values, say) => {
    const announceChannelId = fieldValue(values, "announceChannelId", SAMPLE_CHANNEL_ID);
    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "drop",
          DESCRIPTION: say("Launch a timed giveaway drop", "Lancer un cadeau limité dans le temps"),
          PERMISSION: "MANAGE_GUILD",
        },
        inputs: {
          OPTIONS: {
            block: {
              type: "command_option",
              fields: {
                NAME: "prize",
                DESCRIPTION: say("Prize name", "Nom du lot"),
                KIND: "string",
                REQUIRED: true,
              },
            },
          },
          ACTIONS: {
            block: {
              type: "variable_set",
              fields: { SCOPE: "local", NAME: "clean_prize" },
              inputs: {
                VALUE: {
                  block: {
                    type: "value_text_op",
                    fields: { OP: "uppercase" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "value_text_op",
                          fields: { OP: "trim" },
                          inputs: {
                            VALUE: { block: { type: "value_option", fields: { NAME: "prize" } } },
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
                  fields: { SCOPE: "local", NAME: "rarity" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_random_choice",
                        fields: {
                          ITEMS: say(
                            "Legendary, Epic, Rare, Common",
                            "Légendaire, Épique, Rare, Commun",
                          ),
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "local", NAME: "ends_at" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_discord_timestamp",
                            fields: { STYLE: "relative" },
                            inputs: {
                              OFFSET: { block: { type: "value_number", fields: { NUM: 300 } } },
                            },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "send_rich_message",
                          fields: {
                            CHANNEL_ID: announceChannelId,
                            CONTENT: say(
                              "🎲 **{var:clean_prize}** drop! Tier: `{var:rarity}` — ends {var:ends_at} ||Bonus roll by {user}||",
                              "🎲 Cadeau **{var:clean_prize}** ! Rareté : `{var:rarity}`, fin {var:ends_at} ||Tirage bonus par {user}||",
                            ),
                            REPLY_TO: "",
                          },
                          inputs: {
                            EMBEDS: {
                              block: richEmbed({
                                title: say(
                                  "Drop Live: {var:clean_prize}",
                                  "Cadeau en jeu : {var:clean_prize}",
                                ),
                                description: say(
                                  "> Rarity: **{var:rarity}**\nCloses {var:ends_at} in <#123456789012345678>",
                                  "> Rareté : **{var:rarity}**\nFin {var:ends_at} dans <#123456789012345678>",
                                ).replace(SAMPLE_CHANNEL_ID, announceChannelId),
                                color: "#a855f7",
                              }),
                            },
                          },
                          next: {
                            block: {
                              type: "reply",
                              fields: {
                                CONTENT: say(
                                  "Drop posted! Tier: `{var:rarity}` — ends {var:ends_at}",
                                  "Cadeau publié ! Rareté : `{var:rarity}`, fin {var:ends_at}",
                                ),
                                EPHEMERAL: true,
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
        type: "slash_command",
        x: 40,
        y: 620,
        fields: {
          NAME: "shout",
          DESCRIPTION: say(
            "Format text with replace, length, and prefix check",
            "Mettre en forme un texte : remplacement, longueur et préfixe",
          ),
        },
        inputs: {
          OPTIONS: {
            block: {
              type: "command_option",
              fields: {
                NAME: "text",
                DESCRIPTION: say("Text to format", "Texte à mettre en forme"),
                KIND: "string",
                REQUIRED: true,
              },
            },
          },
          ACTIONS: {
            block: {
              type: "variable_set",
              fields: { SCOPE: "local", NAME: "shouted" },
              inputs: {
                VALUE: {
                  block: {
                    type: "value_text_replace",
                    inputs: {
                      TEXT: { block: { type: "value_option", fields: { NAME: "text" } } },
                      FROM: { block: { type: "value_text", fields: { TEXT: " " } } },
                      TO: { block: { type: "value_text", fields: { TEXT: " 👏 " } } },
                    },
                  },
                },
              },
              next: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "char_count" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_text_op",
                        fields: { OP: "length" },
                        inputs: {
                          VALUE: { block: { type: "value_option", fields: { NAME: "text" } } },
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "logic_if",
                      inputs: {
                        CONDITION: {
                          block: {
                            type: "logic_compare",
                            fields: { OP: "starts_with" },
                            inputs: {
                              LEFT: {
                                block: { type: "value_option", fields: { NAME: "text" } },
                              },
                              RIGHT: {
                                block: { type: "value_text", fields: { TEXT: "urgent" } },
                              },
                            },
                          },
                        },
                        THEN: {
                          block: {
                            type: "reply",
                            fields: {
                              CONTENT: "🚨 **{var:shouted}** (`{var:char_count}` chars)",
                              EPHEMERAL: false,
                            },
                          },
                        },
                        ELSE: {
                          block: {
                            type: "reply",
                            fields: {
                              CONTENT: say(
                                "📢 {var:shouted} (`{var:char_count}` chars)",
                                "📢 {var:shouted} (`{var:char_count}` caractères)",
                              ),
                              EPHEMERAL: false,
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
    ];

    return {
      blocks: {
        languageVersion: 0,
        blocks,
      },
    };
  },
  logic_flow_toolkit: (_values, say) => {
    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "checklist",
          DESCRIPTION: say(
            "Build a formatted checklist and slot list",
            "Créer une liste mise en forme et ses emplacements",
          ),
        },
        inputs: {
          OPTIONS: {
            block: {
              type: "command_option",
              fields: {
                NAME: "items",
                DESCRIPTION: say(
                  "Comma-separated items (optional)",
                  "Éléments séparés par des virgules (facultatif)",
                ),
                KIND: "string",
                REQUIRED: false,
              },
            },
          },
          ACTIONS: {
            block: {
              type: "variable_set",
              fields: { SCOPE: "local", NAME: "bullets" },
              inputs: { VALUE: { block: { type: "value_text", fields: { TEXT: "" } } } },
              next: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "source_list" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_coalesce",
                        inputs: {
                          VALUE: { block: { type: "value_option", fields: { NAME: "items" } } },
                          FALLBACK: {
                            block: {
                              type: "value_text",
                              fields: {
                                TEXT: say("Design, Build, Ship", "Concevoir, Construire, Livrer"),
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "flow_for_each",
                      fields: { SEPARATOR: ",", ITEM_VAR: "entry" },
                      inputs: {
                        LIST: {
                          block: {
                            type: "variable_get",
                            fields: { SCOPE: "local", NAME: "source_list" },
                          },
                        },
                        DO: {
                          block: {
                            type: "variable_set",
                            fields: { SCOPE: "local", NAME: "bullets" },
                            inputs: {
                              VALUE: {
                                block: {
                                  type: "value_concat",
                                  inputs: {
                                    LEFT: {
                                      block: {
                                        type: "logic_ternary",
                                        inputs: {
                                          CONDITION: {
                                            block: {
                                              type: "logic_is_empty",
                                              inputs: {
                                                VALUE: {
                                                  block: {
                                                    type: "variable_get",
                                                    fields: { SCOPE: "local", NAME: "bullets" },
                                                  },
                                                },
                                              },
                                            },
                                          },
                                          WHEN_TRUE: {
                                            block: { type: "value_text", fields: { TEXT: "" } },
                                          },
                                          WHEN_FALSE: {
                                            block: {
                                              type: "value_concat",
                                              inputs: {
                                                LEFT: {
                                                  block: {
                                                    type: "variable_get",
                                                    fields: { SCOPE: "local", NAME: "bullets" },
                                                  },
                                                },
                                                RIGHT: {
                                                  block: {
                                                    type: "value_text",
                                                    fields: { TEXT: "\n" },
                                                  },
                                                },
                                              },
                                            },
                                          },
                                        },
                                      },
                                    },
                                    RIGHT: {
                                      block: {
                                        type: "value_concat",
                                        inputs: {
                                          LEFT: {
                                            block: { type: "value_text", fields: { TEXT: "• " } },
                                          },
                                          RIGHT: {
                                            block: {
                                              type: "variable_get",
                                              fields: { SCOPE: "local", NAME: "entry" },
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
                      next: {
                        block: {
                          type: "variable_set",
                          fields: { SCOPE: "local", NAME: "slots" },
                          inputs: {
                            VALUE: { block: { type: "value_text", fields: { TEXT: "" } } },
                          },
                          next: {
                            block: {
                              type: "flow_repeat",
                              fields: { INDEX_VAR: "slot" },
                              inputs: {
                                COUNT: { block: { type: "value_number", fields: { NUM: 5 } } },
                                DO: {
                                  block: {
                                    type: "logic_if_elseif",
                                    inputs: {
                                      COND1: {
                                        block: {
                                          type: "logic_compare",
                                          fields: { OP: "equal" },
                                          inputs: {
                                            LEFT: {
                                              block: {
                                                type: "variable_get",
                                                fields: { SCOPE: "local", NAME: "slot" },
                                              },
                                            },
                                            RIGHT: {
                                              block: { type: "value_number", fields: { NUM: 2 } },
                                            },
                                          },
                                        },
                                      },
                                      THEN1: { block: { type: "flow_continue" } },
                                      COND2: {
                                        block: {
                                          type: "logic_compare",
                                          fields: { OP: "greater" },
                                          inputs: {
                                            LEFT: {
                                              block: {
                                                type: "variable_get",
                                                fields: { SCOPE: "local", NAME: "slot" },
                                              },
                                            },
                                            RIGHT: {
                                              block: { type: "value_number", fields: { NUM: 3 } },
                                            },
                                          },
                                        },
                                      },
                                      THEN2: { block: { type: "flow_break" } },
                                    },
                                    next: {
                                      block: {
                                        type: "variable_set",
                                        fields: { SCOPE: "local", NAME: "slots" },
                                        inputs: {
                                          VALUE: {
                                            block: {
                                              type: "value_concat",
                                              inputs: {
                                                LEFT: {
                                                  block: {
                                                    type: "logic_ternary",
                                                    inputs: {
                                                      CONDITION: {
                                                        block: {
                                                          type: "logic_is_empty",
                                                          inputs: {
                                                            VALUE: {
                                                              block: {
                                                                type: "variable_get",
                                                                fields: {
                                                                  SCOPE: "local",
                                                                  NAME: "slots",
                                                                },
                                                              },
                                                            },
                                                          },
                                                        },
                                                      },
                                                      WHEN_TRUE: {
                                                        block: {
                                                          type: "value_text",
                                                          fields: { TEXT: "" },
                                                        },
                                                      },
                                                      WHEN_FALSE: {
                                                        block: {
                                                          type: "value_concat",
                                                          inputs: {
                                                            LEFT: {
                                                              block: {
                                                                type: "variable_get",
                                                                fields: {
                                                                  SCOPE: "local",
                                                                  NAME: "slots",
                                                                },
                                                              },
                                                            },
                                                            RIGHT: {
                                                              block: {
                                                                type: "value_text",
                                                                fields: { TEXT: ", " },
                                                              },
                                                            },
                                                          },
                                                        },
                                                      },
                                                    },
                                                  },
                                                },
                                                RIGHT: {
                                                  block: {
                                                    type: "variable_get",
                                                    fields: { SCOPE: "local", NAME: "slot" },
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
                              next: {
                                block: {
                                  type: "reply",
                                  fields: {
                                    CONTENT: say(
                                      "**Checklist**\n{var:bullets}\n\nActive slots: `{var:slots}`",
                                      "**Liste**\n{var:bullets}\n\nEmplacements actifs : `{var:slots}`",
                                    ),
                                    EPHEMERAL: false,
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
      {
        type: "slash_command",
        x: 40,
        y: 780,
        fields: {
          NAME: "rank",
          DESCRIPTION: say(
            "Award bonus points and show your tiered rank",
            "Donner des points bonus et afficher votre rang",
          ),
        },
        inputs: {
          OPTIONS: {
            block: {
              type: "command_option",
              fields: {
                NAME: "bonus",
                DESCRIPTION: say("Points to add (default 10)", "Points à ajouter (10 par défaut)"),
                KIND: "number",
                REQUIRED: false,
              },
            },
          },
          ACTIONS: {
            block: {
              type: "logic_if_only",
              inputs: {
                CONDITION: {
                  block: {
                    type: "logic_not",
                    inputs: {
                      VALUE: {
                        block: {
                          type: "logic_var_exists",
                          fields: { SCOPE: "member", NAME: "points" },
                        },
                      },
                    },
                  },
                },
                THEN: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "member", NAME: "points" },
                    inputs: {
                      VALUE: { block: { type: "value_number", fields: { NUM: 0 } } },
                    },
                  },
                },
              },
              next: {
                block: {
                  type: "variable_change",
                  fields: { SCOPE: "member", NAME: "points" },
                  inputs: {
                    BY: {
                      block: {
                        type: "value_coalesce",
                        inputs: {
                          VALUE: { block: { type: "value_option", fields: { NAME: "bonus" } } },
                          FALLBACK: { block: { type: "value_number", fields: { NUM: 10 } } },
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "logic_if_elseif",
                      inputs: {
                        COND1: {
                          block: {
                            type: "logic_compare",
                            fields: { OP: "greater_or_equal" },
                            inputs: {
                              LEFT: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "member", NAME: "points" },
                                },
                              },
                              RIGHT: { block: { type: "value_number", fields: { NUM: 100 } } },
                            },
                          },
                        },
                        THEN1: {
                          block: {
                            type: "variable_set",
                            fields: { SCOPE: "local", NAME: "rank" },
                            inputs: {
                              VALUE: {
                                block: { type: "value_text", fields: { TEXT: say("Gold", "Or") } },
                              },
                            },
                          },
                        },
                        COND2: {
                          block: {
                            type: "logic_compare",
                            fields: { OP: "greater_or_equal" },
                            inputs: {
                              LEFT: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "member", NAME: "points" },
                                },
                              },
                              RIGHT: { block: { type: "value_number", fields: { NUM: 25 } } },
                            },
                          },
                        },
                        THEN2: {
                          block: {
                            type: "variable_set",
                            fields: { SCOPE: "local", NAME: "rank" },
                            inputs: {
                              VALUE: {
                                block: {
                                  type: "value_text",
                                  fields: { TEXT: say("Silver", "Argent") },
                                },
                              },
                            },
                          },
                        },
                        ELSE: {
                          block: {
                            type: "variable_set",
                            fields: { SCOPE: "local", NAME: "rank" },
                            inputs: {
                              VALUE: {
                                block: {
                                  type: "value_text",
                                  fields: { TEXT: say("Bronze", "Bronze") },
                                },
                              },
                            },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "reply",
                          fields: {
                            CONTENT: say(
                              "{user} is now **{var:rank}** (`{member:points}` pts)",
                              "{user} a maintenant le rang **{var:rank}** (`{member:points}` pts)",
                            ),
                            EPHEMERAL: false,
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
    ];

    return {
      blocks: {
        languageVersion: 0,
        blocks,
      },
    };
  },
  daily_bag_quest: (_values, say) => {
    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "daily",
          DESCRIPTION: say(
            "Claim a daily random item into your bag",
            "Réclamer un objet au hasard chaque jour",
          ),
        },
        inputs: {
          ACTIONS: {
            block: {
              type: "flow_cooldown",
              fields: { SCOPE: "member", NAME: "daily" },
              inputs: {
                SECONDS: { block: { type: "value_number", fields: { NUM: 60 } } },
                ON_COOLDOWN: {
                  block: {
                    type: "reply",
                    fields: {
                      CONTENT: say(
                        "⏳ Already claimed! Come back {cooldown.until} (`{cooldown.remaining}s` left).",
                        "⏳ Déjà réclamé ! Revenez {cooldown.until} (encore `{cooldown.remaining}s`).",
                      ),
                      EPHEMERAL: true,
                    },
                    next: { block: { type: "flow_stop" } },
                  },
                },
              },
              next: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "loot" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_random_choice",
                        fields: {
                          ITEMS: say(
                            "Ruby, Compass, Shield, Lantern",
                            "Rubis, Boussole, Bouclier, Lanterne",
                          ),
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "member", NAME: "inventory" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_list_append",
                            fields: { SEPARATOR: ",", UNIQUE: true },
                            inputs: {
                              LIST: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "member", NAME: "inventory" },
                                },
                              },
                              ITEM: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "local", NAME: "loot" },
                                },
                              },
                            },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "variable_set",
                          fields: { SCOPE: "local", NAME: "bag_count" },
                          inputs: {
                            VALUE: {
                              block: {
                                type: "value_list_length",
                                fields: { SEPARATOR: "," },
                                inputs: {
                                  LIST: {
                                    block: {
                                      type: "variable_get",
                                      fields: { SCOPE: "member", NAME: "inventory" },
                                    },
                                  },
                                },
                              },
                            },
                          },
                          next: {
                            block: {
                              type: "reply",
                              fields: {
                                CONTENT: say(
                                  "🎒 Found **{var:loot}**! Bag (`{var:bag_count}` item(s)): `{member:inventory}`",
                                  "🎒 **{var:loot}** trouvé ! Sac (`{var:bag_count}` objet(s)) : `{member:inventory}`",
                                ),
                                EPHEMERAL: false,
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
        type: "slash_command",
        x: 40,
        y: 440,
        fields: {
          NAME: "use",
          DESCRIPTION: say(
            "Use an item from your inventory bag",
            "Utiliser un objet de votre inventaire",
          ),
        },
        inputs: {
          OPTIONS: {
            block: {
              type: "command_option",
              fields: {
                NAME: "item",
                DESCRIPTION: say("Item name to use", "Nom de l'objet à utiliser"),
                KIND: "string",
                REQUIRED: true,
              },
            },
          },
          ACTIONS: {
            block: {
              type: "logic_if",
              inputs: {
                CONDITION: {
                  block: {
                    type: "logic_list_contains",
                    fields: { SEPARATOR: ",", CASE_SENSITIVE: false },
                    inputs: {
                      LIST: {
                        block: {
                          type: "variable_get",
                          fields: { SCOPE: "member", NAME: "inventory" },
                        },
                      },
                      ITEM: { block: { type: "value_option", fields: { NAME: "item" } } },
                    },
                  },
                },
                THEN: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "member", NAME: "inventory" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "value_list_remove",
                          fields: { SEPARATOR: ",", CASE_SENSITIVE: false },
                          inputs: {
                            LIST: {
                              block: {
                                type: "variable_get",
                                fields: { SCOPE: "member", NAME: "inventory" },
                              },
                            },
                            ITEM: { block: { type: "value_option", fields: { NAME: "item" } } },
                          },
                        },
                      },
                    },
                    next: {
                      block: {
                        type: "variable_set",
                        fields: { SCOPE: "local", NAME: "remaining_count" },
                        inputs: {
                          VALUE: {
                            block: {
                              type: "value_list_length",
                              fields: { SEPARATOR: "," },
                              inputs: {
                                LIST: {
                                  block: {
                                    type: "variable_get",
                                    fields: { SCOPE: "member", NAME: "inventory" },
                                  },
                                },
                              },
                            },
                          },
                        },
                        next: {
                          block: {
                            type: "reply",
                            fields: {
                              CONTENT:
                                "✨ Used **{option.item}** (`{var:remaining_count}` item(s) left).",
                              EPHEMERAL: false,
                            },
                          },
                        },
                      },
                    },
                  },
                },
                ELSE: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "local", NAME: "first_item" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "value_list_get",
                          fields: { SEPARATOR: "," },
                          inputs: {
                            LIST: {
                              block: {
                                type: "variable_get",
                                fields: { SCOPE: "member", NAME: "inventory" },
                              },
                            },
                            INDEX: { block: { type: "value_number", fields: { NUM: 1 } } },
                          },
                        },
                      },
                    },
                    next: {
                      block: {
                        type: "reply",
                        fields: {
                          CONTENT: say(
                            "❌ Item not in bag. Next slot: `{var:first_item}`",
                            "❌ Cet objet n'est pas dans le sac. Emplacement suivant : `{var:first_item}`",
                          ),
                          EPHEMERAL: true,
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
    ];

    return {
      blocks: {
        languageVersion: 0,
        blocks,
      },
    };
  },
  temporary_voice: (values, say) => ({
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: "voice_join",
          x: 40,
          y: 40,
          fields: { CHANNEL_ID: fieldValue(values, "lobbyChannelId") },
          inputs: {
            ACTIONS: {
              block: chain([
                {
                  type: "create_temporary_voice",
                  fields: {
                    NAME: "🔊 {user.name}",
                    CATEGORY_ID: fieldValue(values, "categoryId"),
                    USER_LIMIT: 0,
                  },
                },
                {
                  type: "send_message",
                  fields: {
                    CHANNEL_ID: "{created.channel.id}",
                    CONTENT: say(
                      "{user}, this voice channel is yours. It is deleted when the last person leaves.",
                      "{user}, ce salon vocal est à vous. Il est supprimé quand la dernière personne en sort.",
                    ),
                    REPLY_TO: "",
                  },
                },
              ]),
            },
          },
        },
      ],
    },
  }),
};

/** Every template in `locale`, with the blocks it adds. */
export function botTemplates(locale: Locale): BotTemplate[] {
  const say = sayIn(locale);
  return templateCatalog(locale).map((info) => ({
    ...info,
    build: (values) => TEMPLATE_BUILDS[info.id](values, say),
  }));
}
