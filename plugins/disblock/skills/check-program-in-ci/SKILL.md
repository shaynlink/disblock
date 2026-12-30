---
name: check-program-in-ci
description: Keep a Disblock bot's program in a repository, check it in continuous integration and deploy it from there with the disblock command. Use when the user wants to version, back up, automatically check or automatically deploy a Disblock bot's program.
---

# Check and deploy a Disblock program in CI

The `disblock` command reads, checks, saves and deploys programs. Its source is in the `crates/cli` folder of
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

The check reads the bot's plan and data, so it needs the network.

## Saving and deploying

Only when the user wants the repository to change the bot:

1. After editing the file, `disblock push <bot> bot.json` saves it as a new version, which is not
   online, and writes the version's number in the file. Commit the file with that number.
2. The push is refused when the bot has a later version than the file, saved in the editor for
   instance. Read it with `disblock pull <bot> --version <number>`, and bring its changes into the
   file. `--base` skips that check: use it only when the user wants to drop the other version.
3. `disblock deploy <bot> <version>` puts a version online in the test environment, and
   `disblock promote <bot>` puts the version tested online in production.

To deploy when a change is merged, CI needs a second token that also allows deploying to test, kept
apart from the one that only reads. Add production only if the user asks for it.

```yaml
- run: disblock deploy <bot-id> "$(jq .version bot.json)"
  env:
    DISBLOCK_TOKEN: ${{ secrets.DISBLOCK_DEPLOY_TOKEN }}
```
