import type * as Blockly from "blockly";
import type { BlockCategorySlug } from "../data/blockCategories.ts";
import { insertBlockState } from "./catalog.ts";
import type { Locale } from "../i18n/locales.ts";
import { sayIn } from "../lib/say.ts";
import { inEachLocale } from "../i18n/catalog.ts";

export interface BlockSnippet {
  id: string;
  title: string;
  category: BlockCategorySlug;
  colour: string;
  description: string;
  searchText: string;
  state: Blockly.serialization.blocks.State;
}

/** Sets who can use the channel the snippet just created, then goes on with `rest`. */
function channelAccess(
  targetKind: "role" | "member",
  targetId: string,
  preset: "allow_view_send" | "deny_view",
  rest: Pick<Blockly.serialization.blocks.State, "next">,
): { block: Blockly.serialization.blocks.State } {
  return {
    block: {
      type: "set_channel_permission",
      fields: {
        CHANNEL_ID: "{created.channel.id}",
        TARGET_KIND: targetKind,
        TARGET_ID: targetId,
        PRESET: preset,
      },
      ...rest,
    },
  };
}

function buildSnippets(locale: Locale): readonly BlockSnippet[] {
  const say = sayIn(locale);
  return [
    {
      id: "staff_guard",
      title: say("Staff role guard", "Réservé au rôle du staff"),
      category: "moderation",
      colour: "#cc3333",
      description: say(
        "Deny non-staff users with an ephemeral notice and stop execution.",
        "Refuse les membres hors staff avec un message visible par eux seuls, puis arrête l'exécution.",
      ),
      searchText: say(
        "staff role guard permission check if not has_role stop ephemeral",
        "réservé rôle staff garde permission vérifier si non has_role stop éphémère",
      ),
      state: {
        type: "logic_if",
        inputs: {
          CONDITION: {
            block: {
              type: "logic_not",
              inputs: {
                VALUE: {
                  block: {
                    type: "has_role",
                    fields: { ROLE_ID: "222222222222222222" },
                  },
                },
              },
            },
          },
          THEN: {
            block: {
              type: "reply",
              fields: {
                CONTENT: say(
                  "Only staff members can run this action.",
                  "Seuls les membres du staff peuvent faire cette action.",
                ),
                EPHEMERAL: true,
              },
              next: {
                block: { type: "flow_stop" },
              },
            },
          },
        },
      },
    },
    {
      id: "confirm_buttons",
      title: say("Confirm / Cancel buttons", "Boutons Confirmer / Annuler"),
      category: "components",
      colour: "#c25412",
      description: say(
        "Send an ephemeral confirmation prompt with Confirm and Cancel action buttons.",
        "Envoie une demande de confirmation visible uniquement par la personne, avec les boutons Confirmer et Annuler.",
      ),
      searchText: say(
        "confirm cancel buttons prompt reply_rich interaction",
        "confirmer annuler boutons demande réponse reply_rich interaction",
      ),
      state: {
        type: "reply_rich",
        fields: {
          CONTENT: say("Are you sure you want to continue?", "Voulez-vous vraiment continuer ?"),
          EPHEMERAL: true,
        },
        inputs: {
          COMPONENTS: {
            block: {
              type: "component_button",
              fields: {
                LABEL: say("Confirm", "Confirmer"),
                STYLE: "success",
                ID: "confirm_action",
                EMOJI: "✅",
                DISABLED: false,
              },
              next: {
                block: {
                  type: "component_button",
                  fields: {
                    LABEL: say("Cancel", "Annuler"),
                    STYLE: "secondary",
                    ID: "cancel_action",
                    EMOJI: "✖️",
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
      id: "welcome_embed",
      title: say("Styled embed card", "Embed mis en forme"),
      category: "embeds",
      colour: "#2b63d9",
      description: say(
        "Send a rich welcome/announcement embed with two fields and timestamp.",
        "Envoie un embed de bienvenue ou d'annonce avec deux champs et la date.",
      ),
      searchText: say(
        "welcome announcement embed card fields timestamp send_rich_message",
        "bienvenue annonce embed carte champs date send_rich_message",
      ),
      state: {
        type: "send_rich_message",
        fields: { CONTENT: "", CHANNEL_ID: "{channel.id}", REPLY_TO: "" },
        inputs: {
          EMBEDS: {
            block: {
              type: "embed",
              fields: {
                TITLE: say("Welcome to the server!", "Bienvenue sur le serveur !"),
                DESCRIPTION: say(
                  "Glad to have you here, {user}. Check the rules and pick your roles.",
                  "Ravis de vous voir, {user}. Lisez le règlement et choisissez vos rôles.",
                ),
                COLOR: "#5865F2",
                TIMESTAMP: true,
              },
              inputs: {
                PARTS: {
                  block: {
                    type: "embed_field",
                    fields: { NAME: say("Member", "Membre"), VALUE: "{user.name}", INLINE: true },
                    next: {
                      block: {
                        type: "embed_field",
                        fields: { NAME: say("Channel", "Salon"), VALUE: "{channel}", INLINE: true },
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
      id: "member_xp",
      title: say("Add member XP (+10)", "Donner de l'XP au membre (+10)"),
      category: "variables",
      colour: "#8b45c7",
      description: say(
        "Increment member:xp by 10 and reply with the updated total.",
        "Ajoute 10 à member:xp et répond avec le nouveau total.",
      ),
      searchText: say(
        "member xp counter variable change add points reply",
        "membre xp compteur variable changer ajouter points réponse",
      ),
      state: {
        type: "variable_change",
        fields: { SCOPE: "member", NAME: "xp" },
        inputs: {
          BY: { block: { type: "value_number", fields: { NUM: 10 } } },
        },
        next: {
          block: {
            type: "reply",
            fields: {
              CONTENT: say(
                "{user} earned +10 XP! Current XP: **{member:xp}**",
                "{user} a gagné +10 XP ! XP actuelle : **{member:xp}**",
              ),
              EPHEMERAL: false,
            },
          },
        },
      },
    },
    {
      id: "ticket_channel",
      title: say("Private ticket channel + intro", "Salon de ticket privé + message d'accueil"),
      category: "channels-and-threads",
      colour: "#0f7f78",
      description: say(
        "Create a channel hidden from everyone but the user, your staff and the bot, and post a welcome message. Choose a role your bot has, then your staff role.",
        "Crée un salon caché à tous sauf à l'utilisateur, à votre staff et au bot, et poste un message d'accueil. Choisissez un rôle que votre bot possède, puis celui de votre staff.",
      ),
      searchText: say(
        "ticket channel create_channel set_channel_permission created.channel",
        "ticket salon privé create_channel set_channel_permission created.channel",
      ),
      state: {
        type: "create_channel",
        fields: {
          KIND: "text",
          NAME: "ticket-{user.name}",
          CATEGORY_ID: "",
          TOPIC: say("Support request for {user.name}", "Demande d'aide de {user.name}"),
          SLOWMODE_SECONDS: 0,
        },
        // The bot comes first: hiding the channel from @everyone hides it from the bot too. Its
        // role and the staff's are left empty, so that the editor asks for them.
        next: channelAccess("role", "", "allow_view_send", {
          // The ID of the @everyone role is the server's.
          next: channelAccess("role", "{server.id}", "deny_view", {
            next: channelAccess("member", "{user.id}", "allow_view_send", {
              next: channelAccess("role", "", "allow_view_send", {
                next: {
                  block: {
                    type: "send_message",
                    fields: {
                      CHANNEL_ID: "{created.channel.id}",
                      CONTENT: say(
                        "Welcome {user}! Staff will help you here shortly.",
                        "Bienvenue {user} ! Le staff va bientôt vous répondre.",
                      ),
                    },
                  },
                },
              }),
            }),
          }),
        }),
      },
    },
    {
      id: "mod_audit_log",
      title: say("Audit log embed notice", "Embed de journal d'audit"),
      category: "moderation",
      colour: "#cc3333",
      description: say(
        "Post a structured amber audit-log embed summarizing actor and channel.",
        "Poste un embed orange de journal d'audit qui résume l'auteur et le salon.",
      ),
      searchText: say(
        "audit mod log embed actor timestamp notice",
        "audit journal modération embed auteur date avis",
      ),
      state: {
        type: "send_rich_message",
        fields: { CONTENT: "", CHANNEL_ID: "{channel.id}", REPLY_TO: "" },
        inputs: {
          EMBEDS: {
            block: {
              type: "embed",
              fields: {
                TITLE: say("Audit Event", "Événement d'audit"),
                DESCRIPTION: say(
                  "Triggered by {user} (`{user.id}`) in {channel}.",
                  "Déclenché par {user} (`{user.id}`) dans {channel}.",
                ),
                COLOR: "#F59E0B",
                TIMESTAMP: true,
              },
            },
          },
        },
      },
    },
    {
      id: "repeat_countdown",
      title: say("Repeat loop with continue guard", "Boucle qui saute un tour"),
      category: "flow",
      colour: "#b45309",
      description: say(
        "Iterate 4 times with index step, skipping step 2 via continue and formatting output.",
        "Répète 4 fois avec le numéro du tour, saute le tour 2 et met en forme le résultat.",
      ),
      searchText: say(
        "repeat loop index continue flow_repeat value_concat",
        "répéter boucle numéro tour sauter flow_repeat value_concat",
      ),
      state: {
        type: "variable_set",
        fields: { SCOPE: "local", NAME: "trail" },
        inputs: {
          VALUE: { block: { type: "value_text", fields: { TEXT: "" } } },
        },
        next: {
          block: {
            type: "flow_repeat",
            fields: { INDEX_VAR: "step" },
            inputs: {
              COUNT: { block: { type: "value_number", fields: { NUM: 4 } } },
              DO: {
                block: {
                  type: "logic_if_only",
                  inputs: {
                    CONDITION: {
                      block: {
                        type: "logic_compare",
                        fields: { OP: "equal" },
                        inputs: {
                          LEFT: {
                            block: {
                              type: "variable_get",
                              fields: { SCOPE: "local", NAME: "step" },
                            },
                          },
                          RIGHT: { block: { type: "value_number", fields: { NUM: 2 } } },
                        },
                      },
                    },
                    THEN: { block: { type: "flow_continue" } },
                  },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "local", NAME: "trail" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_concat",
                            inputs: {
                              LEFT: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "local", NAME: "trail" },
                                },
                              },
                              RIGHT: {
                                block: {
                                  type: "value_concat",
                                  inputs: {
                                    LEFT: { block: { type: "value_text", fields: { TEXT: " #" } } },
                                    RIGHT: {
                                      block: {
                                        type: "variable_get",
                                        fields: { SCOPE: "local", NAME: "step" },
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
            next: {
              block: {
                type: "reply",
                fields: {
                  CONTENT: say("Steps:{var:trail}", "Tours :{var:trail}"),
                  EPHEMERAL: false,
                },
              },
            },
          },
        },
      },
    },
    {
      id: "for_each_checklist",
      title: say("For-each comma list formatter", "Liste à virgules en liste à puces"),
      category: "flow",
      colour: "#b45309",
      description: say(
        "Split a list (with fallback default) into Markdown checklist bullets.",
        "Découpe une liste (avec une valeur par défaut) en cases à cocher Markdown.",
      ),
      searchText: say(
        "for_each loop list split separator coalesce concat markdown checklist",
        "pour chaque boucle liste découper séparateur coalesce concat markdown cases",
      ),
      state: {
        type: "variable_set",
        fields: { SCOPE: "local", NAME: "bullets" },
        inputs: {
          VALUE: { block: { type: "value_text", fields: { TEXT: "" } } },
        },
        next: {
          block: {
            type: "flow_for_each",
            fields: { SEPARATOR: ",", ITEM_VAR: "item" },
            inputs: {
              LIST: {
                block: {
                  type: "value_coalesce",
                  inputs: {
                    VALUE: { block: { type: "value_text", fields: { TEXT: "{option.items}" } } },
                    FALLBACK: {
                      block: { type: "value_text", fields: { TEXT: "Design, Build, Ship" } },
                    },
                  },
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
                              type: "variable_get",
                              fields: { SCOPE: "local", NAME: "bullets" },
                            },
                          },
                          RIGHT: {
                            block: {
                              type: "value_concat",
                              inputs: {
                                LEFT: { block: { type: "value_text", fields: { TEXT: "\n• " } } },
                                RIGHT: {
                                  block: {
                                    type: "variable_get",
                                    fields: { SCOPE: "local", NAME: "item" },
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
                type: "reply",
                fields: { CONTENT: "**Checklist**{var:bullets}", EPHEMERAL: false },
              },
            },
          },
        },
      },
    },
    {
      id: "tiered_else_if",
      title: say("3-tier else-if rank check", "Rang à 3 niveaux avec sinon si"),
      category: "logic-and-state",
      colour: "#1873b8",
      description: say(
        "Branch across Gold, Silver, and Bronze tiers using else-if and var_exists.",
        "Choisit entre Or, Argent et Bronze avec « sinon si » et « existe ».",
      ),
      searchText: say(
        "else if tiered rank branch points logic_if_elseif ternary var_exists",
        "sinon si rang niveau branche points logic_if_elseif ternary var_exists",
      ),
      state: {
        type: "logic_if_elseif",
        inputs: {
          COND1: {
            block: {
              type: "logic_compare",
              fields: { OP: "greater_or_equal" },
              inputs: {
                LEFT: {
                  block: { type: "variable_get", fields: { SCOPE: "member", NAME: "points" } },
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
                VALUE: { block: { type: "value_text", fields: { TEXT: say("Gold", "Or") } } },
              },
            },
          },
          COND2: {
            block: {
              type: "logic_compare",
              fields: { OP: "greater_or_equal" },
              inputs: {
                LEFT: {
                  block: { type: "variable_get", fields: { SCOPE: "member", NAME: "points" } },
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
                VALUE: { block: { type: "value_text", fields: { TEXT: say("Silver", "Argent") } } },
              },
            },
          },
          ELSE: {
            block: {
              type: "variable_set",
              fields: { SCOPE: "local", NAME: "rank" },
              inputs: {
                VALUE: { block: { type: "value_text", fields: { TEXT: say("Bronze", "Bronze") } } },
              },
            },
          },
        },
        next: {
          block: {
            type: "reply",
            fields: {
              CONTENT: say("{user} rank: **{var:rank}**", "Rang de {user} : **{var:rank}**"),
              EPHEMERAL: false,
            },
          },
        },
      },
    },
    {
      id: "cooldown_daily",
      title: say("Member cooldown guard + feedback", "Délai de récupération par membre + message"),
      category: "flow",
      colour: "#b45309",
      description: say(
        "Prevent spam by enforcing a 60s member cooldown and replying with live remaining countdown.",
        "Évite le spam avec un délai de 60 s par membre et répond avec le temps restant.",
      ),
      searchText: say(
        "cooldown rate limit anti spam daily member timer remaining until stop",
        "délai récupération limite anti spam quotidien membre minuteur restant jusqu'à stop",
      ),
      state: {
        type: "flow_cooldown",
        fields: { SCOPE: "member", NAME: "daily" },
        inputs: {
          SECONDS: { block: { type: "value_number", fields: { NUM: 60 } } },
          ON_COOLDOWN: {
            block: {
              type: "reply",
              fields: {
                CONTENT: say(
                  "⏳ Slow down! Available {cooldown.until} (`{cooldown.remaining}s` left).",
                  "⏳ Doucement ! Disponible {cooldown.until} (encore `{cooldown.remaining}s`).",
                ),
                EPHEMERAL: true,
              },
              next: { block: { type: "flow_stop" } },
            },
          },
        },
        next: {
          block: {
            type: "reply",
            fields: {
              CONTENT: say("✅ Ready! Executed successfully.", "✅ Prêt ! C'est fait."),
              EPHEMERAL: false,
            },
          },
        },
      },
    },
  ];
}

/** Every snippet, its name, description and blocks' texts in one language. */
export const blockSnippets: (locale: Locale) => readonly BlockSnippet[] =
  inEachLocale(buildSnippets);

/** Inserts a multi-block snippet into the workspace and auto-connects when possible. */
export function insertSnippet(
  workspace: Blockly.Workspace,
  snippet: BlockSnippet,
  targetBlock?: Blockly.Block | null,
): Blockly.Block {
  return insertBlockState(workspace, snippet.state, targetBlock);
}
