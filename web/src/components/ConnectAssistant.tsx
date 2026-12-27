import { useI18n } from "../lib/useI18n.ts";
import { CopyButton, Input, Panel, PanelBody, PanelHeader } from "./ui.tsx";

/** The repository assistants install the plugin from (`plugins/disblock`). */
const PLUGIN_REPOSITORY = "shaynlink/disblock";

const CLAUDE_CODE_COMMAND = `claude plugin marketplace add ${PLUGIN_REPOSITORY} && claude plugin install disblock@disblock`;
const CODEX_COMMAND = `codex plugin marketplace add ${PLUGIN_REPOSITORY} && codex plugin add disblock@disblock && codex mcp login disblock`;

/** How to give an AI assistant access to the account through the MCP server. */
export function ConnectAssistant() {
  const { copy } = useI18n();
  const text = copy.apiAccess;
  return (
    <Panel>
      <PanelHeader title={text.assistantTitle} description={text.assistantDescription} />
      <PanelBody className="grid gap-5">
        <Setup
          name="Claude Code"
          label={text.assistantCommand("Claude Code")}
          value={CLAUDE_CODE_COMMAND}
          hint={text.claudeCodeHint}
        />
        <Setup
          name="Codex"
          label={text.assistantCommand("Codex")}
          value={CODEX_COMMAND}
          hint={text.codexHint}
        />
        <Setup
          name={text.otherAssistants}
          label={text.serverAddress}
          value={`${window.location.origin}/mcp`}
          hint={text.otherAssistantsHint}
        />
        <div className="grid gap-1.5">
          <p className="text-sm font-medium">{text.browserAssistant}</p>
          <p className="text-xs text-ink-muted">{text.browserAssistantHint}</p>
        </div>
      </PanelBody>
    </Panel>
  );
}

function Setup({
  name,
  label,
  value,
  hint,
}: {
  name: string;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-medium">{name}</p>
      <div className="flex items-center gap-2">
        <Input
          readOnly
          aria-label={label}
          value={value}
          onFocus={(event) => event.target.select()}
          className="flex-1 font-mono text-xs"
        />
        <CopyButton value={value} />
      </div>
      <p className="text-xs text-ink-muted">{hint}</p>
    </div>
  );
}
