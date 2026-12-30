import { Fragment, useEffect, useRef } from "react";
import { PLACEHOLDER_GROUP_NAMES } from "../../blocks/placeholders.ts";
import type { TextToken, TextVariable } from "../../blocks/textVariables.ts";
import { problemMessage } from "../../blocks/textVariables.ts";
import { cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { Tag } from "../Tag.tsx";
import { keepFocus } from "./useSuggestions.ts";
import { pairText } from "../../i18n/catalog.ts";

/** The variables to choose from, under the name of their group unless they were searched. */
export function VariableList({
  id,
  variables,
  query,
  active,
  onActive,
  onPick,
  className,
}: {
  id: string;
  variables: readonly TextVariable[];
  query: string | null;
  active: number;
  onActive: (index: number) => void;
  onPick: (token: string) => void;
  className?: string;
}) {
  const { copy, locale } = useI18n();
  const text = copy.editor.variables;
  const activeRow = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (variables.length === 0) {
    return (
      <p className="px-2.5 py-3 text-xs text-ink-muted">
        {query ? text.noMatch(query) : text.none}
      </p>
    );
  }
  return (
    <div
      id={id}
      role="listbox"
      aria-label={text.list.title}
      className={cn("overflow-y-auto overscroll-contain p-1", className)}
    >
      {variables.map((variable, index) => {
        const isActive = index === active;
        const startsGroup = !query && variable.group !== variables[index - 1]?.group;
        return (
          <Fragment key={variable.token}>
            {startsGroup && (
              <div
                role="presentation"
                className="px-1.5 pt-2 pb-1 text-[11px] font-medium text-ink-faint first:pt-1"
              >
                {pairText(PLACEHOLDER_GROUP_NAMES[variable.group], locale)}
              </div>
            )}
            <button
              ref={isActive ? activeRow : undefined}
              id={`${id}-${index}`}
              type="button"
              role="option"
              aria-selected={isActive}
              tabIndex={-1}
              onMouseDown={keepFocus}
              onMouseMove={() => active >= 0 && onActive(index)}
              onClick={() => onPick(variable.token)}
              title={variable.example ? text.example(variable.example) : undefined}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1 text-left hover:bg-surface-3",
                isActive && "bg-surface-3",
              )}
            >
              <code className="max-w-[55%] shrink-0 truncate font-mono text-xs font-semibold text-ink">
                {variable.token}
              </code>
              <span className="min-w-0 flex-1 truncate text-xs text-ink-muted">
                {variable.description}
              </span>
              {variable.availability === "sometimes" && variable.group !== "variable" && (
                <Tag tone="warning" title={text.sometimesTitle}>
                  {text.sometimes}
                </Tag>
              )}
              {variable.type !== "String" && <Tag>{text.types[variable.type]}</Tag>}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

/** What is wrong with the variables of a text. */
export function TokenProblems({ tokens }: { tokens: readonly TextToken[] }) {
  const { copy, locale } = useI18n();
  const messages = new Set(
    tokens.flatMap(({ token, problem }) =>
      problem ? [problemMessage(token, problem, copy.editor.variables.problems, locale)] : [],
    ),
  );
  return (
    <div role="status">
      {messages.size > 0 && (
        <ul className="space-y-1 rounded-sm bg-warning-soft px-2 py-1.5 text-xs text-ink">
          {[...messages].map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
