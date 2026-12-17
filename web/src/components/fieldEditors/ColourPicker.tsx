import { useEffect, useState } from "react";
import { PRESET_COLOURS, readHexColour } from "../../blocks/colorField.ts";
import type { ColourSession } from "../../blocks/fieldSessions.ts";
import { cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { Button } from "../ui.tsx";
import { keepFocus } from "./useSuggestions.ts";

/** Below a colour field: common colours, any other one, or none. */
export function ColourPicker({ session }: { session: ColourSession }) {
  const { copy } = useI18n();
  const text = copy.editor.fields.colour;
  const { input } = session;
  const [value, setValue] = useState(input.value);
  const colour = readHexColour(value)?.toUpperCase();

  useEffect(() => {
    const onInput = () => setValue(input.value);
    input.setAttribute("aria-label", text.label);
    input.addEventListener("input", onInput);
    return () => input.removeEventListener("input", onInput);
  }, [input, text]);

  const change = (next: string) => {
    session.change(next);
    setValue(next);
  };

  return (
    <div className="w-64 p-1.5 font-sans text-ink">
      <div role="group" aria-label={text.presets} className="flex justify-between">
        {PRESET_COLOURS.map((preset) => (
          <button
            key={preset}
            type="button"
            tabIndex={-1}
            aria-label={preset}
            aria-pressed={preset === colour}
            title={preset}
            onMouseDown={keepFocus}
            onClick={() => {
              change(preset);
              session.close();
            }}
            className={cn(
              "size-5 cursor-pointer rounded-full border border-line-control outline-offset-2",
              preset === colour && "outline-2 outline-focus",
            )}
            style={{ backgroundColor: preset }}
          />
        ))}
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium whitespace-nowrap">
          <input
            type="color"
            value={colour ?? PRESET_COLOURS[0]}
            onChange={(event) => change(event.target.value.toUpperCase())}
            className="h-6 w-8 cursor-pointer rounded-sm border border-line-control bg-surface-1 p-0.5"
          />
          {text.custom}
        </label>
        <Button
          size="sm"
          variant="ghost"
          disabled={value === ""}
          onMouseDown={keepFocus}
          onClick={() => {
            change("");
            session.close();
          }}
        >
          {text.clear}
        </Button>
      </div>
    </div>
  );
}
