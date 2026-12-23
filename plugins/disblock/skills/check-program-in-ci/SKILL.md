---
name: check-program-in-ci
description: Keep a Disblock bot's program in a repository and check it in continuous integration with the disblock command. Use when the user wants to version, back up or automatically check a Disblock bot's program.
---

# Check a Disblock program in CI

The `disblock` command reads and checks programs. Its source is in the `crates/cli` folder of
`https://github.com/shaynlink/disblock`:

```bash
cargo install --git https://github.com/shaynlink/disblock disblock-cli
```

1. On the user's computer, `disblock login`, then save the program online in the repository:
   `disblock pull <bot> -o bot.json`.
2. Ask the user to create a personal token on their account page, under API and applications, with
   only the permission to read bots and only this bot, and to save it as the secret
   `DISBLOCK_TOKEN` of their CI. Never ask for the token itself, and never write it in a file.
3. Add a step that runs `disblock validate <bot-id> bot.json`. Use the ID: a name can change. The
   command ends with 1 when the program is refused, and prints why.

```yaml
- run: disblock validate <bot-id> bot.json
  env:
    DISBLOCK_TOKEN: ${{ secrets.DISBLOCK_TOKEN }}
```

The check reads the bot's plan and data, so it needs the network. The command cannot save a program
to Disblock: the repository is a copy, and the editor stays the source.
