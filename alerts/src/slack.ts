import type { Message } from "./state.ts";

const MAX_MESSAGES = 15;
const COLORS = { critical: "#d92d20", warning: "#f79009", resolved: "#12b76a", info: "#667085" };

interface Attachment {
  color: string;
  fallback: string;
  text: string;
  mrkdwn_in: string[];
}

export function slackPayload(messages: Message[]): { text: string; attachments: Attachment[] } {
  const shown = messages.slice(0, MAX_MESSAGES).map(attachment);
  const hidden = messages.length - shown.length;
  if (hidden > 0) {
    shown.push(entry(COLORS.info, `Et ${hidden} autres.`, `Et ${hidden} autres.`));
  }
  // The text is what a phone's notification shows.
  return { text: messages.length === 1 ? "" : `${messages.length} alertes Disblock`, attachments: shown };
}

function attachment(message: Message): Attachment {
  if (message.kind === "started") {
    const title = "Surveillance Disblock active";
    return entry(
      COLORS.info,
      title,
      [`*${title}*`, ...message.lines.map((line) => `• ${escape(line)}`)].join("\n"),
    );
  }
  const item = message.kind === "occurrence" ? message.occurrence : message.alert;
  const title = `<${item.link}|${escape(item.title)}>`;
  if (message.kind === "resolved") {
    return entry(COLORS.resolved, `Résolu : ${item.title}`, `*Résolu : ${title}*`);
  }
  const prefix = message.kind === "reminder" ? "Toujours en cours : " : "";
  return entry(
    COLORS[item.severity],
    `${prefix}${item.title}`,
    `*${prefix}${title}*\n${escape(item.detail)}`,
  );
}

function entry(color: string, fallback: string, text: string): Attachment {
  return { color, fallback, text, mrkdwn_in: ["text"] };
}

/** Error titles come from users' content: `<!channel>` in one must not ping the channel. */
function escape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export async function postToSlack(webhookUrl: string, messages: Message[]): Promise<void> {
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(slackPayload(messages)),
    signal: AbortSignal.timeout(10_000),
  });
  await response.body?.cancel();
  if (!response.ok) {
    throw new Error(`Slack a répondu ${response.status}`);
  }
}
