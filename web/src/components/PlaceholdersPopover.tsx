import { useMemo, useState } from "react";
import { Braces, Check, Copy, Search } from "lucide-react";
import { Button, Dialog, Input } from "./ui.tsx";

interface PlaceholderEntry {
  token: string;
  category:
    | "User & Role"
    | "Channel & Message"
    | "Command & UI"
    | "Created Resources"
    | "Variables";
  description: string;
  example: string;
}

const PLACEHOLDER_ENTRIES: readonly PlaceholderEntry[] = [
  {
    token: "{user}",
    category: "User & Role",
    description: "Mention of the triggering user",
    example: "<@123456789>",
  },
  {
    token: "{user.name}",
    category: "User & Role",
    description: "Username or display name of the user",
    example: "alice",
  },
  {
    token: "{user.id}",
    category: "User & Role",
    description: "Snowflake ID of the triggering user",
    example: "100000000000000001",
  },
  {
    token: "{target}",
    category: "User & Role",
    description: "Target user mention (user context / member events)",
    example: "<@987654321>",
  },
  {
    token: "{target.id}",
    category: "User & Role",
    description: "Target user Snowflake ID",
    example: "987654321012345678",
  },
  {
    token: "{role}",
    category: "User & Role",
    description: "Mention of the relevant or triggering role",
    example: "@Moderators",
  },
  {
    token: "{role.name}",
    category: "User & Role",
    description: "Name of the role without mention ping",
    example: "Moderators",
  },
  {
    token: "{channel}",
    category: "Channel & Message",
    description: "Mention link to the current channel",
    example: "<#123456789>",
  },
  {
    token: "{channel.id}",
    category: "Channel & Message",
    description: "Snowflake ID of the current channel",
    example: "123456789012345678",
  },
  {
    token: "{channel.name}",
    category: "Channel & Message",
    description: "Name of the current channel",
    example: "general",
  },
  {
    token: "{message.id}",
    category: "Channel & Message",
    description: "ID of the triggering message",
    example: "222222222222222222",
  },
  {
    token: "{message.content}",
    category: "Channel & Message",
    description: "Text content of the triggering message",
    example: "hello world",
  },
  {
    token: "{emoji}",
    category: "Channel & Message",
    description: "Emoji used in a reaction trigger",
    example: "👍",
  },
  {
    token: "{option.NAME}",
    category: "Command & UI",
    description: "Slash command option value (replace NAME)",
    example: "{option.reason}",
  },
  {
    token: "{selected}",
    category: "Command & UI",
    description: "Chosen value from a select menu",
    example: "billing",
  },
  {
    token: "{modal.ID}",
    category: "Command & UI",
    description: "Submitted modal field value (replace ID)",
    example: "{modal.summary}",
  },
  {
    token: "{created.channel}",
    category: "Created Resources",
    description: "Mention link to a channel created earlier in this flow",
    example: "<#333333333>",
  },
  {
    token: "{created.channel.id}",
    category: "Created Resources",
    description: "ID of a created channel (useful in channel ID fields)",
    example: "333333333333333333",
  },
  {
    token: "{created.role}",
    category: "Created Resources",
    description: "Mention of a role created earlier in this flow",
    example: "@Ticket Access",
  },
  {
    token: "{created.role.id}",
    category: "Created Resources",
    description: "ID of a created role",
    example: "444444444444444444",
  },
  {
    token: "{created.invite.code}",
    category: "Created Resources",
    description: "Invite code created in this flow",
    example: "abcXYZ",
  },
  {
    token: "{created.invite.url}",
    category: "Created Resources",
    description: "Full discord.gg invite URL created in this flow",
    example: "https://discord.gg/abcXYZ",
  },
  {
    token: "{created.event.id}",
    category: "Created Resources",
    description: "Scheduled event ID created in this flow",
    example: "555555555555555555",
  },
  {
    token: "{created.webhook.id}",
    category: "Created Resources",
    description: "Webhook ID created earlier in this flow",
    example: "666666666666666666",
  },
  {
    token: "{audit.action}",
    category: "Channel & Message",
    description: "Audit log action type (e.g. MemberBanAdd, ChannelUpdate)",
    example: "MemberBanAdd",
  },
  {
    token: "{audit.target_id}",
    category: "Channel & Message",
    description: "Target ID affected by the audit log entry",
    example: "987654321012345678",
  },
  {
    token: "{audit.reason}",
    category: "Channel & Message",
    description: "Audit log moderation reason if provided",
    example: "Spamming links",
  },
  {
    token: "{stage.topic}",
    category: "Channel & Message",
    description: "Topic of a Stage instance trigger",
    example: "Community Town Hall",
  },
  {
    token: "{expression.count}",
    category: "Channel & Message",
    description: "Current total of server emojis or stickers after update",
    example: "42",
  },
  {
    token: "{now.unix}",
    category: "Channel & Message",
    description: "Current event time as Unix timestamp seconds (usable inside <t:{now.unix}:R>)",
    example: "1735689600",
  },
  {
    token: "{cooldown.remaining}",
    category: "Variables",
    description: "Whole seconds remaining inside an active cooldown branch",
    example: "42",
  },
  {
    token: "{cooldown.until}",
    category: "Variables",
    description: "Dynamic Discord countdown (<t:UNIX:R>) when an active cooldown ends",
    example: "<t:1735689900:R>",
  },
  {
    token: "{var:NAME}",
    category: "Variables",
    description: "Reads a local variable from the current flow",
    example: "{var:step_count}",
  },
  {
    token: "{member:NAME}",
    category: "Variables",
    description: "Reads a persistent per-member variable",
    example: "{member:xp}",
  },
  {
    token: "{server:NAME}",
    category: "Variables",
    description: "Reads a persistent per-server variable",
    example: "{server:ticket_counter}",
  },
];

const CATEGORIES = [
  "All",
  "User & Role",
  "Channel & Message",
  "Command & UI",
  "Created Resources",
  "Variables",
] as const;

/**
 * Toolbar trigger + searchable reference dialog listing all dynamic Disblock placeholders.
 */
export function PlaceholdersPopover({
  open: controlledOpen,
  onOpenChange,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLACEHOLDER_ENTRIES.filter((entry) => {
      if (category !== "All" && entry.category !== category) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        entry.token.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const copyToken = async (token: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(token);
      window.setTimeout(() => {
        setCopiedToken((current) => (current === token ? null : current));
      }, 1500);
    } catch {
      // Clipboard API requires secure context / focus permissions.
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        title="Browse dynamic placeholders"
      >
        <Braces className="size-3.5" aria-hidden="true" />
        Placeholders
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Dynamic placeholders"
        description="Click Copy to grab a placeholder token and paste it into any text, embed, channel ID, or role ID field."
        size="xl"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search placeholders (e.g. created.channel, option, var)…"
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={
                  category === cat
                    ? "cursor-pointer rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
                    : "cursor-pointer rounded-md border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted"
                }
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="max-h-[50dvh] divide-y overflow-y-auto rounded-lg border">
            {filtered.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                No placeholders match "{query}".
              </p>
            ) : (
              filtered.map((entry) => {
                const copied = copiedToken === entry.token;
                return (
                  <div
                    key={entry.token}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">
                          {entry.token}
                        </code>
                        <span className="text-[11px] text-muted-foreground">{entry.category}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {entry.description} · e.g.{" "}
                        <span className="font-mono">{entry.example}</span>
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void copyToken(entry.token)}
                      aria-label={`Copy ${entry.token}`}
                    >
                      {copied ? (
                        <>
                          <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" aria-hidden="true" />
                          Copy
                        </>
                      )}
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}
