---
name: change-bot
description: Design or change a Discord bot built with Disblock - commands, buttons, events, schedules, messages - and check the result against Discord's limits and the bot's plan. Use when the user wants a new feature or a change in a Disblock bot.
---

# Design a change to a Disblock bot

Use the tools of the `disblock` MCP server.

1. Read the bot: `get_bot` for its plan, `get_program` for what it does today. Keep the handlers the
   user did not mention exactly as they are.
2. Call `describe_program_format` without arguments to see what exists, then once more with the
   names you need. Unknown fields are refused: use the exact ones, never guess.
3. Write the whole program, not only the new handler: names and command groups are checked together.
4. Call `validate_program`. It stops at the first error, so fix it and check again until `valid` is
   true.
   - `location` gives the place, counted from 0.
   - `plan_required` names the plan the bot needs. Tell the user, and offer a version without that
     block when one exists.
5. Never invent a Discord ID. Ask the user for channel, role and server IDs.

## Writing good handlers

- A command must answer within 3 seconds. Start with `defer_interaction` when an action calls a
  website or waits.
- Use `ephemeral` answers for errors and settings, so that they do not fill the channel.
- A button or menu needs its own handler, with the `id` of the component.
- Check the member's permissions before moderation actions.

## Presenting the result

Nothing is saved: these tools cannot write to the bot yet. Give the user the steps to follow in the
Disblock editor: the trigger to add, then each action in order with its values. Say that the program
was checked, and give the JSON only if they ask for it.
