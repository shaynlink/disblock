import { useEffect, useMemo, useState } from "react";
import { type DiscordChoice, discordChoices } from "../../blocks/discordPicker.ts";
import type { ResourceSession } from "../../blocks/fieldSessions.ts";
import { searchable } from "../../blocks/textEditing.ts";
import { TextVariables } from "../../blocks/textVariables.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type { BotResources } from "../../types.ts";
import { TokenProblems, VariableList } from "./VariableList.tsx";
import { keepFocus } from "./useSuggestions.ts";

/** How many choices of a server are listed before asking for a search. */
const MAX_CHOICES = 40;

function matches({ id, name, detail }: DiscordChoice, query: string): boolean {
  return [id, name, detail ?? ""].some((words) => searchable(words).includes(query));
}

/** Below a channel, role or member field: what the bot's servers have, and the variables. */
export function ResourcePicker({
  session,
  resources,
}: {
  session: ResourceSession;
  resources: BotResources | null;
}) {
  const { copy, locale } = useI18n();
  const text = copy.editor.variables;
  const { block, field, input, resource } = session;
  const fieldName = field.name ?? "";
  const reader = useMemo(() => new TextVariables(block.workspace, locale), [block, locale]);
  const [value, setValue] = useState(input.value);
  // What the field already held is not a search: everything is listed until something is typed.
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onInput = () => {
      setValue(input.value);
      setQuery(input.value);
    };
    input.setAttribute("aria-label", text.picker.search[resource]);
    input.addEventListener("input", onInput);
    return () => input.removeEventListener("input", onInput);
  }, [input, resource, text]);

  const wanted = searchable(query.trim().replace(/^[@#{]/, ""));
  const variables = useMemo(
    () => reader.offeredIds(block, fieldName, resource),
    [reader, block, fieldName, resource],
  );
  const offered = variables.filter(({ token, description }) =>
    [token, description].some((words) => searchable(words).includes(wanted)),
  );
  const servers = useMemo(() => discordChoices(resources, resource), [resources, resource]);
  const found = servers
    .map(({ server, choices }) => ({
      server,
      choices: choices.filter((choice) => matches(choice, wanted)),
    }))
    .filter(({ choices }) => choices.length > 0);

  return (
    <div className="w-[340px] max-w-[82vw] font-sans text-ink" onMouseDown={keepFocus}>
      <TokenProblems tokens={reader.read(block, fieldName, value)} />
      <div className="max-h-72 overflow-y-auto overscroll-contain">
        {offered.length > 0 && (
          <VariableList
            id="resource-variables"
            variables={offered}
            query={null}
            active={-1}
            onActive={() => {}}
            onPick={session.pick}
          />
        )}
        <div className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-ink-faint">
          {text.picker.fromBot}
        </div>
        {servers.length === 0 && (
          <p className="px-2.5 pb-2 text-xs text-ink-muted">{text.picker.noServer}</p>
        )}
        {servers.length > 0 && found.length === 0 && (
          <p className="px-2.5 pb-2 text-xs text-ink-muted">
            {wanted === "" ? text.picker.empty[resource] : text.picker.noMatch(query.trim())}
          </p>
        )}
        {found.map(({ server, choices }) => (
          <section key={server} aria-label={server} className="p-1">
            <h4 className="truncate px-1.5 pb-1 text-xs font-semibold">{server}</h4>
            {choices.slice(0, MAX_CHOICES).map((choice) => (
              <button
                key={choice.id}
                type="button"
                tabIndex={-1}
                onClick={() => session.pick(choice.id)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1 text-left text-xs hover:bg-surface-3"
              >
                {choice.colour && (
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: choice.colour }}
                    aria-hidden="true"
                  />
                )}
                <span className="min-w-0 truncate">{choice.name}</span>
                {choice.detail && (
                  <span className="ml-auto truncate text-ink-faint">{choice.detail}</span>
                )}
              </button>
            ))}
            {choices.length > MAX_CHOICES && (
              <p className="px-1.5 py-1 text-xs text-ink-faint">
                {text.picker.more(choices.length - MAX_CHOICES)}
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
