---
name: change-bot
description: Change a Discord bot built with Disblock - commands, buttons, events, schedules, messages - check the result, save it as a new version and put it online in the test environment. Use when the user wants a new feature or a change in a Disblock bot.
---

# Change a Disblock bot

Use the tools of the `disblock` MCP server.

1. Read the bot: `get_bot` for its plan and environments, `list_versions` for its latest version,
   then `get_program` with that version. The latest version can be ahead of the one online: someone
   saved it without deploying it. Tell the user when it is, and start from it unless they say
   otherwise. Keep the handlers the user did not mention exactly as they are.
2. Call `describe_program_format` without arguments to see what exists, then once more with the
   names you need. Unknown fields are refused: use the exact ones, never guess.
3. Write the whole program, not only the new handler: names and command groups are checked together.
4. Call `validate_program`. It stops at the first error, so fix it and check again until `valid` is
   true.
   - `location` gives the place, counted from 0.
   - `plan_required` names the plan the bot needs. Tell the user, and offer a version without that
     block when one exists.
5. Never invent a Discord ID. Ask the user for channel, role and server IDs.
6. Say what changes, then call `save_version` with the number of the version you started from as
   `base_version`. Saving puts nothing online.
   - `version_conflict`: someone saved a version in the meantime. Read it, make the change again
     from it, and save. Never send its number with a program that does not have its changes.
7. When the bot has a test environment, call `deploy_to_test` and tell the user what to try, and in
   which server.

## Writing good handlers

- A command must answer within 3 seconds. Start with `defer_interaction` when an action calls a
  website or waits.
- Use `ephemeral` answers for errors and settings, so that they do not fill the channel.
- A button or menu needs its own handler, with the `id` of the component.
- Check the member's permissions before moderation actions.

## Going to production

`deploy_to_production` changes what the bot does for everyone, at once. Call it only when the user
asks for this version to go to production, never as the next step of a change. Going back is
deploying the previous version the same way.

## Presenting the result

Give the number of the version, what it changes, and where it is online. The user can open it as
blocks in the Disblock editor. Give the JSON only if they ask for it.

When a tool answers `insufficient_scope`, the user did not give you that permission. Name it, and
say that connecting Disblock again gives the choice. Without the permission to save, give the steps
to follow in the editor: the trigger to add, then each action in order with its values.
