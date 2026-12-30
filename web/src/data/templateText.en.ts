import { type TemplateId, templateInfo } from "../blocks/templateCatalog.ts";
import type { TemplateText, TemplateTexts } from "./templateText.ts";

/** The catalog is in English: its names and setup fields are the page's. */
function fromCatalog(id: TemplateId, text: Omit<TemplateText, "name" | "fields">): TemplateText {
  const { name, fields } = templateInfo(id, "en");
  return {
    ...text,
    name,
    fields: Object.fromEntries(fields.map(({ key, label, hint }) => [key, { label, hint }])),
  };
}

export const TEMPLATE_TEXT_EN: TemplateTexts = {
  welcome: fromCatalog("welcome", {
    title: "Discord welcome bot template",
    seoTitle: "Discord welcome bot template, with goodbyes | Disblock",
    seoDescription:
      "A Discord welcome bot you edit as blocks: an embed for each new member, a starter role, a join counter and a goodbye message. No code, hosted 24/7.",
    summary:
      "Greet each new member with an embed card, give them a starter role, count arrivals and announce departures.",
    highlights: [
      "A welcome embed and a goodbye embed in the channel you choose",
      "A starter role given as soon as someone joins",
      "A join counter you can show anywhere with `{server:member_joins}`",
    ],
    how: [
      "Someone joins the server: the bot gives them the starter role.",
      "The `member_joins` counter goes up by one. It is a saved server variable, so it survives restarts.",
      "The bot posts “Welcome {user}!” with an embed that shows the arrival number and the member's ID.",
      "When someone leaves, a second embed says goodbye in the same channel.",
    ],
    ideas: [
      "Add a link to your rules or a list of channels to visit in the embed.",
      "Send the greeting as a private message as well.",
      "Mention a staff role every hundred arrivals, with a condition on the counter.",
    ],
    faq: [
      {
        question: "Why does a welcome bot need the Server Members intent?",
        answer:
          "Discord only tells a bot about arrivals and departures if its application has the **Server Members** intent. You enable it in the Discord Developer Portal, as the [Discord setup guide](discord-setup#privileged-intents) shows.",
      },
      {
        question: "Can I welcome members with a free bot?",
        answer:
          "Yes, with a button instead of an event. The [Verification Gate](templates/verification-gate) template shows your rules and gives the member role on a click, on every plan.",
      },
    ],
  }),
  verification_gate: fromCatalog("verification_gate", {
    title: "Discord verification bot template",
    seoTitle: "Discord verification bot template (free) | Disblock",
    seoDescription:
      "A free Discord verification bot: post your rules, members click “I accept” to get the member role, and the bot counts them. No code, no intents.",
    summary:
      "Post your rules with `/verify-panel`: members click “I accept” to get the member role, and each one is counted.",
    highlights: [
      "A rules embed with an “I accept” button",
      "The member role given on acceptance, once",
      "A counter of verified members, `{server:verified_members}`",
    ],
    how: [
      "You run `/verify-panel`, which only members with the Manage Server permission can use.",
      "The bot posts your rules in an embed, with a green “I accept” button.",
      "A member clicks: the bot checks whether they already have the role, and gives it if not.",
      "They get a private reply with their verified member number.",
    ],
    ideas: [
      "Hide your channels from everyone but the member role, so new members see the rules first.",
      "Open a form with a question instead of giving the role at once.",
      "Log each verification in a staff channel.",
    ],
    faq: [
      {
        question: "Why does the bot fail to give the role?",
        answer:
          "Discord refuses to let a bot give a role placed above its own. In **Server Settings → Roles**, drag the bot's role above the member role, and check that it has the Manage Roles permission.",
      },
      {
        question: "Does a button verification stop raids?",
        answer:
          "It slows down simple spam accounts, because they must click before they can write. It is not a captcha: for a targeted raid, combine it with Discord's own verification level and AutoMod.",
      },
    ],
  }),
  levels: fromCatalog("levels", {
    title: "Discord leveling bot template",
    seoTitle: "Discord leveling bot template: XP and ranks | Disblock",
    seoDescription:
      "A Discord leveling bot you edit as blocks: XP for reactions, a /claim-xp command, level-up announcements and a /rank card. No code, hosted 24/7.",
    summary:
      "Reward reactions and `/claim-xp` with saved XP, announce level-ups, and show each member's `/rank` card.",
    highlights: [
      "5 XP for each reaction a member adds",
      "15 to 30 bonus XP with `/claim-xp`",
      "A level every 100 XP, announced in your channel",
    ],
    how: [
      "A member reacts to a message: they earn 5 XP, saved per member.",
      "`/claim-xp` adds a random amount between 15 and 30.",
      "At 100 XP, the bot takes 100 XP off, adds a level and announces it in your channel.",
      "`/rank` shows the member's level and progress in an embed.",
    ],
    ideas: [
      "Add a cooldown to `/claim-xp`, as the Free version does: here it has none.",
      "Give a role at level 5, 10 and 20.",
      "Make each level harder by comparing XP with the level times 100.",
    ],
    faq: [
      {
        question: "Do members earn XP for their messages?",
        answer:
          "Not in this template: it counts reactions and a command. You can add a message trigger with the same XP blocks, and a cooldown so that spam earns nothing. The [levels guide](blog/discord-levels-system) explains the choices.",
      },
      {
        question: "Is there a free leveling bot?",
        answer:
          "Yes. [Levels with commands](templates/command-levels) keeps the levels and the `/rank` card, and replaces reactions with one `/claim-xp` an hour. It runs on the Free plan.",
      },
    ],
  }),
  command_levels: fromCatalog("command_levels", {
    title: "Free Discord leveling bot template",
    seoTitle: "Free Discord leveling bot with commands | Disblock",
    seoDescription:
      "A free Discord leveling bot: members claim XP once an hour with /claim-xp, level up every 100 XP and check their /rank card. No code, no intents.",
    summary:
      "Members claim 15–30 XP once an hour with `/claim-xp`, level up every 100 XP, and check their `/rank` card.",
    highlights: [
      "One `/claim-xp` an hour for each member",
      "A level every 100 XP",
      "A `/rank` card with level and progress",
    ],
    how: [
      "A member runs `/claim-xp`: the bot picks a random amount between 15 and 30 XP and saves it.",
      "If they come back within the hour, a private reply says when they can claim again.",
      "At 100 XP, the bot takes 100 XP off, adds a level and congratulates them.",
      "`/rank` shows their level and XP in an embed.",
    ],
    ideas: [
      "Change the hour to a day for a slower pace.",
      "Give a role when a member reaches a level.",
      "Add a bonus for members who hold a supporter role.",
    ],
    faq: [
      {
        question: "Why commands instead of XP for each message?",
        answer:
          "A command reaches the bot without a permanent connection to Discord, so it works on the Free plan, never sleeps and needs no privileged intent. It also gives nothing to spam.",
      },
      {
        question: "Do members lose their XP if I edit the bot?",
        answer:
          "No. XP and levels are saved member variables: they stay when you change the blocks, as long as you keep the names `xp` and `level`.",
      },
    ],
  }),
  reaction_roles: fromCatalog("reaction_roles", {
    title: "Discord reaction roles bot template",
    seoTitle: "Discord reaction roles bot template | Disblock",
    seoDescription:
      "A Discord reaction roles bot you edit as blocks: post a panel, give a role when a member reacts and remove it when they take the reaction back.",
    summary:
      "Post a panel with `/roles-panel`, give a role when members react, and remove it when they take the reaction back.",
    highlights: [
      "A `/roles-panel` command that posts the embed",
      "The role given when the reaction is added",
      "The role removed when the reaction is removed",
    ],
    how: [
      "You run `/roles-panel`, which only members with the Manage Roles permission can use, and the bot posts the embed.",
      "Copy the ID of that message into the **Panel message ID** field, so that only reactions to it count.",
      "A member reacts with your emoji: the bot gives them the role.",
      "They remove the reaction: the bot removes the role.",
    ],
    ideas: [
      "Duplicate the two reaction triggers for each other emoji and role.",
      "Send a private message that confirms the change.",
    ],
    faq: [
      {
        question: "Reaction roles or a role menu?",
        answer:
          "A menu confirms each choice privately, holds up to 25 options and works on a Free bot. Reactions are quicker to spot, but need Starter. The [comparison guide](blog/reaction-roles-vs-select-menu-roles) covers both.",
      },
      {
        question: "Can I use a custom emoji?",
        answer:
          "Yes. Write it as `name:id` in the setup field. To get the ID, type the emoji with a backslash in front of it in Discord.",
      },
    ],
  }),
  role_menu: fromCatalog("role_menu", {
    title: "Discord role menu bot template",
    seoTitle: "Free Discord role menu bot (self roles) | Disblock",
    seoDescription:
      "A free Discord self-role bot: post a dropdown menu of roles, members pick one to get it and pick it again to remove it. No code and no intents.",
    summary:
      "Post a `/roles-panel` with a dropdown of three roles: picking a role gives it, picking it again removes it.",
    highlights: [
      "A `/roles-panel` command that posts the menu",
      "Pick to add, pick again to remove",
      "A private confirmation for each change",
    ],
    how: [
      "You run `/roles-panel`, which only members with the Manage Roles permission can use.",
      "The bot posts an embed with a menu of three roles, under the names you chose.",
      "A member picks a role: the bot checks whether they have it, then gives or removes it.",
      "A private reply confirms the change, so the channel stays clean.",
    ],
    ideas: [
      "Add more options: a Discord menu holds up to 25.",
      "Let members pick several roles at once by raising the menu's maximum.",
      "Make one menu for notifications and another for regions or games.",
    ],
    faq: [
      {
        question: "Do self roles need a paid bot?",
        answer:
          "No. A menu is an interaction, like a slash command, so it works on the Free plan without a privileged intent. Only [reaction roles](templates/reaction-roles) need Starter.",
      },
      {
        question: "Which permission does the bot need?",
        answer:
          "Manage Roles, and a role of its own placed above the ones it gives in **Server Settings → Roles**.",
      },
    ],
  }),
  moderation: fromCatalog("moderation", {
    title: "Discord moderation bot template",
    seoTitle: "Discord moderation bot template with automod | Disblock",
    seoDescription:
      "A Discord moderation bot you edit as blocks: /warn, /mute and /kick for your moderators, a mod log, and a filter that deletes a blocked word.",
    summary:
      "`/warn`, `/mute` and `/kick` for your moderators, a log of every action, and a filter that deletes a blocked word.",
    highlights: [
      "`/warn`, `/mute` (10 minutes) and `/kick`, each with a reason",
      "Warnings that add up: a one-hour timeout at the third, `/warnings` to read them, `/unwarn` to erase one",
      "An embed in your log channel for every action",
      "Messages with the blocked word deleted, and their author told why",
    ],
    how: [
      "A moderator runs a command with a member and a reason. The bot checks that they have the moderator role.",
      "It saves the warning and tells the member in private, times them out for 10 minutes or kicks them. From the third warning on, it also times them out for an hour.",
      "It posts the member, the moderator and the reason in the log channel.",
      "When a message contains the blocked word, the bot deletes it, tells the author in private and logs it. Moderators are exempt.",
    ],
    ideas: [
      "Change the number of warnings that leads to a timeout, or kick at the fifth.",
      "Copy the filter for other words or links.",
      "Add the timeout's length as an option of `/mute`.",
    ],
    faq: [
      {
        question: "Why does the word filter need the Message Content intent?",
        answer:
          "Without it, Discord sends the bot messages with their text left out. Enable **Message Content** in the Discord Developer Portal. The commands work without it.",
      },
      {
        question: "Can I moderate with a free bot?",
        answer:
          "Yes. [Moderation Commands](templates/moderation-commands) has the same commands, warnings and log, without the word filter.",
      },
    ],
  }),
  moderation_commands: fromCatalog("moderation_commands", {
    title: "Free Discord moderation bot template",
    seoTitle: "Free Discord moderation bot: warn, mute, kick | Disblock",
    seoDescription:
      "A free Discord moderation bot with /warn, /mute and /kick, a moderator role check and a log of every action. No code and no privileged intent.",
    summary:
      "`/warn`, `/mute` and `/kick` for members who have your moderator role, with a log of every action.",
    highlights: [
      "`/warn`, `/mute` (10 minutes) and `/kick`, each with a reason",
      "Warnings that add up: a one-hour timeout at the third, `/warnings` to read them, `/unwarn` to erase one",
      "An embed in your log channel for every action",
      "Commands refused to anyone without the moderator role",
    ],
    how: [
      "A moderator runs `/warn`, `/mute` or `/kick` with a member and a reason.",
      "The bot checks the moderator role, and refuses with a private reply if it is missing.",
      "It saves the warning and tells the member in private, times them out for 10 minutes or kicks them. From the third warning on, it also times them out for an hour.",
      "It posts the member, the moderator and the reason in the log channel.",
    ],
    ideas: [
      "Add a `/ban` command by copying `/kick`.",
      "Set each command's permission to show it to moderators only.",
      "Change the number of warnings that leads to a timeout, or kick at the fifth.",
    ],
    faq: [
      {
        question: "Why can the bot not kick or mute someone?",
        answer:
          "The bot needs the Kick Members and Moderate Members permissions, and its role must sit above the member's highest role. No bot can act on the server's owner.",
      },
      {
        question: "Can it delete messages on its own?",
        answer:
          "Not this one: reading messages needs an event, which is part of Starter. See the full [Moderation](templates/moderation) template, or Discord's own AutoMod.",
      },
    ],
  }),
  tickets: fromCatalog("tickets", {
    title: "Discord ticket bot template",
    seoTitle: "Free Discord ticket bot template | Disblock",
    seoDescription:
      "A free Discord ticket bot: members pick a topic in a menu, staff get a numbered card in their channel and claim or close it with a button.",
    summary:
      "Members pick a topic in a menu, and your staff get a numbered ticket card to claim and close.",
    highlights: [
      "A `/ticket-panel` with a menu of three topics",
      "Numbered cards in your staff channel, `{server:ticket_count}`",
      "Claim and Close buttons reserved for staff",
    ],
    how: [
      "A staff member runs `/ticket-panel` and the bot posts the menu.",
      "A member picks General help, Account & roles or Report an issue.",
      "The bot adds one to the ticket count and posts a card in the staff channel, with the topic and the member.",
      "Staff click Claim, then Close: the card shows who handles the ticket. Other members are refused.",
    ],
    ideas: [
      "Rename the topics to match your server.",
      "Open a form to collect the details before the card is posted.",
      "Send the member a private message when their ticket is closed.",
    ],
    faq: [
      {
        question: "Where does the conversation happen?",
        answer:
          "This template is a queue: staff see the request and contact the member. For a channel per ticket, use [Dynamic Tickets](templates/dynamic-tickets). The [ticket guide](blog/discord-ticket-bot-setup) compares both.",
      },
      {
        question: "How many tickets can a free bot handle?",
        answer:
          "Each command, menu choice and button click is one run, and a Free bot has 1,000 runs a month. A ticket that is opened, claimed and closed uses three.",
      },
    ],
  }),
  dynamic_tickets: fromCatalog("dynamic_tickets", {
    title: "Discord ticket bot with channels",
    seoTitle: "Discord ticket bot with a channel per ticket | Disblock",
    seoDescription:
      "A free Discord ticket bot: /ticket creates a channel for the member and your staff, and a button deletes it when the request is solved. No code.",
    summary:
      "`/ticket` creates a channel for the member and your staff, and a button deletes it when the request is solved.",
    highlights: [
      "A `/ticket` command open to every member",
      "A `ticket-name` channel in the category you choose",
      "One button to close the ticket and delete its channel",
    ],
    how: [
      "A member runs `/ticket`: the bot creates a channel named after them.",
      "It hides the channel from `@everyone`, then lets the member and your staff role see it and write in it.",
      "It posts an embed that asks the member to describe the issue, with a close button.",
      "A click on the button deletes the channel, and its messages with it.",
    ],
    ideas: [
      "Let only staff close a ticket, with a role check before the deletion.",
      "Ask for a subject in a form first.",
      "Limit each member to one ticket an hour with a cooldown.",
    ],
    faq: [
      {
        question: "Are the ticket channels private?",
        answer:
          "Yes. The bot hides each one from `@everyone`: the member, your staff role, the bot and the server's administrators see it. Roles that the category you choose lets in see it too.",
      },
      {
        question: "Is the conversation kept when a ticket is closed?",
        answer:
          "No, the channel is deleted. To keep a record, post a summary in a log channel before the deletion, or lock the channel instead of deleting it.",
      },
    ],
  }),
  disblock_faq: fromCatalog("disblock_faq", {
    title: "Discord FAQ bot template",
    seoTitle: "Discord FAQ bot template: help commands | Disblock",
    seoDescription:
      "A free Discord FAQ bot with /help, /docs, /status and /report commands that answer in private. Swap in your own links and texts. No code needed.",
    summary:
      "Four commands, `/help`, `/docs`, `/status` and `/report`, that send members to the right support page in private.",
    highlights: [
      "Four slash commands with private answers",
      "Links in English and French, set in one form",
      "No privileged intent and no permanent connection",
    ],
    how: [
      "A member runs `/help` and gets your main links.",
      "`/docs` opens the documentation in two languages.",
      "`/status` links to your status page.",
      "`/report` points to the channel for bug reports, and says what to include.",
    ],
    ideas: [
      "This is the bot of Disblock's own community: rewrite the answers for your project.",
      "Add a command for each question you answer every week.",
      "Add link buttons under the answers.",
    ],
    faq: [
      {
        question: "Can I use it for something other than Disblock?",
        answer:
          "Yes. The links are setup fields, and each answer is the text of one block. Replace both, and it becomes the help bot of your game, shop or project.",
      },
      {
        question: "Why are the answers private?",
        answer:
          "Only the member who asked sees them, so the same question ten times does not fill the channel. Turn the private option off in the reply block to answer in public.",
      },
    ],
  }),
  automod_shield: fromCatalog("automod_shield", {
    title: "Discord AutoMod bot template",
    seoTitle: "Discord AutoMod bot template with voice kick | Disblock",
    seoDescription:
      "A Discord bot that creates an AutoMod keyword rule, reports each blocked message to your staff, and disconnects a member from voice. No code.",
    summary:
      "Create a Discord AutoMod rule for the words you block, get an alert each time it acts, and disconnect a member from voice.",
    highlights: [
      "A `/setup-automod` command that creates the keyword rule",
      "An alert with the member and the keyword each time the rule acts",
      "A `/vckick` command that disconnects a member from voice",
    ],
    how: [
      "You list the blocked words, then run `/setup-automod` once: the bot creates a rule named “Scam Filter”.",
      "Discord itself blocks matching messages before they appear.",
      "Each time, the bot reports the member and the keyword in your alert channel.",
      "`/vckick` disconnects the member you choose from their voice channel.",
    ],
    ideas: [
      "Mute a member whose messages were blocked three times.",
      "Mention your moderators in the alert.",
      "Add a second rule for invite links.",
    ],
    faq: [
      {
        question: "Who can run /setup-automod and /vckick?",
        answer:
          "Members with the Manage Server permission for the first, and Moderate Members for the second. You can choose another permission in each command's trigger block.",
      },
      {
        question: "AutoMod or a bot that deletes messages?",
        answer:
          "AutoMod blocks a message before anyone reads it, and the bot needs no Message Content intent. A bot that reads messages can do more, such as count warnings: see [Moderation](templates/moderation).",
      },
    ],
  }),
  event_invites: fromCatalog("event_invites", {
    title: "Discord event bot template",
    seoTitle: "Discord event bot template with invites | Disblock",
    seoDescription:
      "A Discord event bot: one command schedules a server event, creates a 24-hour invite link and announces both. It also logs deleted invites.",
    summary:
      "One command schedules a server event, creates an invite and announces both. Deleted invites are logged.",
    highlights: [
      "An `/announce-event` command with the event's title",
      "An invite link valid for 24 hours, posted with the announcement",
      "A log line each time an invite is deleted",
    ],
    how: [
      "You run `/announce-event` with a title.",
      "The bot schedules an event on the server, an hour later and for 90 minutes.",
      "It creates an invite to the channel you chose, valid for 24 hours.",
      "It announces the event and the link in your channel. If an invite is deleted later, it says so there.",
    ],
    ideas: [
      "Add options for the start time and the duration.",
      "Mention an events role in the announcement.",
      "Replace the location, “Discord Stage”, with yours.",
    ],
    faq: [
      {
        question: "Which permissions does the bot need?",
        answer:
          "Manage Events to schedule, Create Invite for the link, and Manage Channels, without which Discord does not report deleted invites.",
      },
      {
        question: "Who can announce an event?",
        answer:
          "Members with the Manage Server permission. You can choose another one in the `/announce-event` trigger block.",
      },
    ],
  }),
  webhook_audit_relay: fromCatalog("webhook_audit_relay", {
    title: "Discord audit log bot template",
    seoTitle: "Discord audit log bot template (webhook) | Disblock",
    seoDescription:
      "A Discord bot that posts each audit log entry to a channel through a webhook, and warns you when a webhook changes. Built with blocks, no code.",
    summary:
      "Post each entry of the server's audit log to a channel, through a webhook, and get a warning when webhooks change.",
    highlights: [
      "Each audit log entry posted as an embed, with its action, author and reason",
      "A webhook created by `/setup-audit-webhook`, with its own name",
      "A warning when a channel's webhooks change",
    ],
    how: [
      "You run `/setup-audit-webhook`: the bot creates a webhook in your log channel and gives you its ID.",
      "You paste that ID in the **Relay webhook ID** field and save.",
      "From then on, each audit log entry is posted: who did what, to whom and why.",
      "If someone changes the webhooks of a channel, the bot reports the channel.",
    ],
    ideas: [
      "Post only bans, kicks and role changes, with a condition on the action.",
      "Send the serious entries to a second channel.",
      "Mention an admin when webhooks change.",
    ],
    faq: [
      {
        question: "Why post the audit log to a channel?",
        answer:
          "Discord keeps its audit log for 45 days and shows it only in the server settings. A channel keeps a searchable copy, and your staff see each entry as it happens.",
      },
      {
        question: "Which permissions does the bot need?",
        answer:
          "View Audit Log to receive the entries and Manage Webhooks to create the relay. Only members with the Manage Server permission can run `/setup-audit-webhook`.",
      },
    ],
  }),
  stage_host_manager: fromCatalog("stage_host_manager", {
    title: "Discord Stage bot template",
    seoTitle: "Discord Stage bot template with slowmode | Disblock",
    seoDescription:
      "A Discord bot for Stage channels: /stage-start opens the Stage, sets slowmode in its chat and announces it; /stage-end closes it. No code.",
    summary:
      "Start and end a Stage with a command, slow down its text channel while it is live, and announce it.",
    highlights: [
      "`/stage-start` opens the Stage with a topic",
      "`/stage-end` closes it and lifts the slowmode",
      "An announcement each time a Stage starts",
    ],
    how: [
      "You run `/stage-start` with a topic: the bot opens the Stage.",
      "It writes the topic on the companion text channel and sets a 5-second slowmode.",
      "When the Stage goes live, it posts an announcement there, even if someone started it by hand.",
      "`/stage-end` closes the Stage, resets the channel's topic and removes the slowmode.",
    ],
    ideas: [
      "Mention an events role in the announcement.",
      "Change the slowmode to suit the size of your audience.",
      "Post a summary or a link to the recording at the end.",
    ],
    faq: [
      {
        question: "Which permissions does the bot need?",
        answer:
          "It must be a moderator of the Stage channel: Manage Channels, Mute Members and Move Members. Manage Channels also covers the slowmode and the topic.",
      },
      {
        question: "Who can start a Stage with the bot?",
        answer:
          "Members with the Manage Channels permission. You can choose another one in the trigger blocks of `/stage-start` and `/stage-end`.",
      },
    ],
  }),
  smart_drop_formatter: fromCatalog("smart_drop_formatter", {
    title: "Discord giveaway drop bot template",
    seoTitle: "Discord drop bot template with countdown | Disblock",
    seoDescription:
      "A free Discord bot that announces a prize drop with a random rarity and a live countdown, plus a /shout command that formats text. No code.",
    summary:
      "Announce a prize drop with a random rarity and a live countdown, and format a message with `/shout`.",
    highlights: [
      "A `/drop` command with a rarity drawn among four",
      "A countdown that each member sees in their own time zone",
      "A `/shout` command that adds claps and counts characters",
    ],
    how: [
      "You run `/drop`, which only members with the Manage Server permission can use, with a prize: the bot cleans the text and puts it in capitals.",
      "It draws a rarity: Legendary, Epic, Rare or Common.",
      "It posts the drop in your channel, with a countdown of 5 minutes.",
      "`/shout` puts a clap between the words of a message, and marks it if it starts with “urgent”.",
    ],
    ideas: [
      "Add a button to enter the drop, and save who clicked.",
      "Make Legendary rarer by writing the other tiers several times in the list.",
    ],
    faq: [
      {
        question: "Does the bot pick a winner?",
        answer:
          "No. The template announces the drop and its end; you choose the winner, or add an entry button and a random draw.",
      },
      {
        question: "How does the countdown work?",
        answer:
          "It is a Discord timestamp, which Discord itself updates. You can create others with the [timestamp generator](tools/discord-timestamp-generator).",
      },
    ],
  }),
  logic_flow_toolkit: fromCatalog("logic_flow_toolkit", {
    title: "Discord bot logic template: loops and lists",
    seoTitle: "Discord bot loops, lists and ranks template | Disblock",
    seoDescription:
      "Learn loops, lists and conditions on a real Discord bot: a /checklist command and a /rank command with three tiers, built with visual blocks.",
    summary:
      "Two small commands to learn from: a checklist built with loops, and a rank with three tiers.",
    highlights: [
      "`/checklist` turns a comma-separated list into bullet points",
      "`/rank` adds points and gives Bronze, Silver or Gold",
      "Every logic block in use: loops, lists, else-if, default values",
    ],
    how: [
      "`/checklist` splits your text at the commas and builds one bullet point per item. Without a text, it uses an example.",
      "A second loop shows how to skip a turn and how to stop early.",
      "`/rank` creates the member's points on first use, then adds 10, or the bonus you give.",
      "Conditions choose the rank: Silver from 25 points, Gold from 100.",
    ],
    ideas: [
      "Open it in the simulator and change the options to see each branch run.",
      "Reuse the loop to announce a list of winners.",
      "Give a role with each rank.",
    ],
    faq: [
      {
        question: "Do I need to know how to code?",
        answer:
          "No. The blocks read like sentences: “for each item”, “if”, “else if”. The [logic and variables guide](logic-and-variables) explains each one.",
      },
      {
        question: "What happens if a loop never ends?",
        answer:
          "It cannot run forever: Disblock limits the work of a run and stops it, then reports the block in the bot's activity.",
      },
    ],
  }),
  daily_bag_quest: fromCatalog("daily_bag_quest", {
    title: "Discord economy bot template: daily loot",
    seoTitle: "Discord daily reward bot with inventory | Disblock",
    seoDescription:
      "A free Discord economy bot: members claim a random item with /daily, keep it in a saved inventory and spend it with /use. No code, no intents.",
    summary:
      "Members claim a random item with `/daily`, keep it in a saved bag, and spend it with `/use`.",
    highlights: [
      "A `/daily` command with a cooldown for each member",
      "A saved inventory, without duplicates",
      "A `/use` command that checks the bag and removes the item",
    ],
    how: [
      "A member runs `/daily`: the bot draws a Ruby, a Compass, a Shield or a Lantern.",
      "It adds the item to their bag, a list saved for each member, and shows its content.",
      "If they come back too early, a private reply gives the time left.",
      "`/use` removes an item from the bag, or says that it is not there.",
    ],
    ideas: [
      "Set the cooldown to 86,400 seconds for a real day: it is 60 seconds here, to make testing easy.",
      "Give each item an effect, such as a role or XP.",
      "Add coins and a `/shop` command.",
    ],
    faq: [
      {
        question: "Are the inventories kept if the bot restarts?",
        answer:
          "Yes. The bag is a saved member variable, stored by Disblock. It also stays when you edit the blocks.",
      },
      {
        question: "Can a member hold the same item twice?",
        answer:
          "Not by default: the list block skips duplicates. Turn off its “no duplicates” option to let items add up.",
      },
    ],
  }),
  temporary_voice: fromCatalog("temporary_voice", {
    title: "Temporary voice channels bot template",
    seoTitle: "Discord temporary voice channels bot template | Disblock",
    seoDescription:
      "A join-to-create Discord bot: members join one voice channel to get their own, and it is deleted once empty. Edit it as blocks, no code.",
    summary:
      "Members join one voice channel to get their own. The bot creates it, moves them in it and deletes it once it is empty.",
    highlights: [
      "A voice channel named after the member who asks for it",
      "Deleted as soon as the last person leaves",
      "No channel left behind when the bot restarts",
    ],
    how: [
      "A member joins the voice channel you chose.",
      "The bot creates a voice channel with their name and moves them in it.",
      "It writes a message in the chat of that channel. Anyone who can see it can join.",
      "When the last person leaves, the bot deletes the channel. If it was offline at that time, it does so within a minute of coming back.",
    ],
    ideas: [
      "Limit the number of members, for example to 2 for a duo.",
      "Add a second trigger with another channel to join, for another category or another limit.",
      "Hide the channel from everyone but the member with the channel permission block.",
    ],
    faq: [
      {
        question: "Which permissions does the bot need?",
        answer:
          "Manage Channels to create and delete the channels, Connect and Move Members to move the member, and Send Messages for the message in the chat.",
      },
      {
        question: "How many temporary channels can a server have?",
        answer:
          "50 at the same time for each bot. Beyond that, the member stays in the channel they joined and the run fails with an explanation in the activity.",
      },
      {
        question: "What happens to the channels if I turn the bot off?",
        answer:
          "They stay while it is off, since nothing can delete them. When you turn it on again, it deletes those that are empty. If you delete the bot, remove the remaining channels by hand.",
      },
    ],
  }),
};
