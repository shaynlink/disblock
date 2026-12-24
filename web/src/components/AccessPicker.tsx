import { useId } from "react";
import type { ApiScope, Bot, GivenAccess } from "../types.ts";
import { CHOICE_CLASS } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { Choice } from "./Choice.tsx";
import { Tag } from "./Tag.tsx";

/** Chooses the permissions and the bots given to a token or an application. */
export function AccessPicker({
  scopes,
  bots,
  value,
  onChange,
  disabled = false,
}: {
  /** The permissions to choose from. */
  scopes: readonly ApiScope[];
  bots: readonly Pick<Bot, "id" | "name">[];
  value: GivenAccess;
  onChange: (value: GivenAccess) => void;
  disabled?: boolean;
}) {
  const { copy } = useI18n();
  const text = copy.apiAccess;
  const name = useId();
  const chosen = value.bot_ids;

  return (
    <div className="grid gap-5">
      <fieldset className="grid gap-3" disabled={disabled}>
        <legend className="mb-2.5 text-sm font-semibold">{text.permissions}</legend>
        {scopes.map((scope) => (
          <Choice
            key={scope}
            label={text.scopes[scope].label}
            hint={text.scopes[scope].hint}
            tag={scope === "deploy:production" && <Tag tone="warning">{text.sensitive}</Tag>}
            control={
              <input
                type="checkbox"
                className={CHOICE_CLASS}
                checked={value.scopes.includes(scope)}
                onChange={(event) =>
                  onChange({
                    ...value,
                    scopes: scopes.filter((item) =>
                      item === scope ? event.target.checked : value.scopes.includes(item),
                    ),
                  })
                }
              />
            }
          />
        ))}
      </fieldset>
      <fieldset className="grid gap-3" disabled={disabled}>
        <legend className="mb-2.5 text-sm font-semibold">{text.bots}</legend>
        <Choice
          label={text.allBots}
          hint={text.allBotsHint}
          control={
            <input
              type="radio"
              name={name}
              className={CHOICE_CLASS}
              checked={chosen === null}
              onChange={() => onChange({ ...value, bot_ids: null })}
            />
          }
        />
        <Choice
          label={text.chosenBots}
          hint={bots.length === 0 ? text.noBots : text.chosenBotsHint}
          control={
            <input
              type="radio"
              name={name}
              className={CHOICE_CLASS}
              checked={chosen !== null}
              disabled={bots.length === 0}
              onChange={() => onChange({ ...value, bot_ids: [] })}
            />
          }
        />
        {chosen !== null && (
          <div className="ml-6.5 grid max-h-48 gap-2 overflow-y-auto">
            {bots.map((bot) => (
              <Choice
                key={bot.id}
                label={bot.name}
                control={
                  <input
                    type="checkbox"
                    className={CHOICE_CLASS}
                    checked={chosen.includes(bot.id)}
                    onChange={(event) =>
                      onChange({
                        ...value,
                        bot_ids: event.target.checked
                          ? [...chosen, bot.id]
                          : chosen.filter((id) => id !== bot.id),
                      })
                    }
                  />
                }
              />
            ))}
          </div>
        )}
      </fieldset>
    </div>
  );
}
