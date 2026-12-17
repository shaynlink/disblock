import { useState } from "react";
import { ImagePlus } from "lucide-react";
import { type BotCanvas, MAX_CANVAS_SIDE, MIN_CANVAS_SIDE } from "../../canvas/canvas.ts";
import type { CanvasCopy } from "../../canvas/copy.ts";
import { CANVAS_TEMPLATES, makeCanvas, SIZE_PRESETS } from "../../canvas/presets.ts";
import { resolveCanvas, sampleValues } from "../../canvas/resolve.ts";
import type { Locale } from "../../data/publicRoutes.ts";
import { cn } from "../../lib/styles.ts";
import { Button, Notice } from "../ui.tsx";
import { LABEL, NumberInput } from "./CanvasFields.tsx";
import { CanvasSvg } from "./CanvasSvg.tsx";

const CARD =
  "cursor-pointer rounded-lg border border-line bg-surface-1 p-3 text-left text-[13px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-2";

/** Where a new canvas starts: empty at a chosen size, or from an example. */
export function CanvasGallery({
  copy,
  locale,
  isFull,
  onCreate,
}: {
  copy: CanvasCopy;
  locale: Locale;
  isFull: boolean;
  onCreate: (canvas: BotCanvas) => void;
}) {
  const [size, setSize] = useState({ width: 1000, height: 500 });
  const [examples] = useState(() =>
    CANVAS_TEMPLATES.filter((template) => template !== "blank").map((template) => {
      const canvas = makeCanvas(template, locale);
      return { template, canvas, drawn: resolveCanvas(canvas, sampleValues(canvas)) };
    }),
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-4xl px-6 py-10">
        <h2 className="font-display text-2xl font-[650] tracking-[-0.01em]">
          {copy.gallery.title}
        </h2>
        <p className="mt-1.5 text-sm text-ink-muted">{copy.gallery.description}</p>
        {isFull ? (
          <Notice tone="warning" className="mt-6">
            {copy.gallery.full}
          </Notice>
        ) : (
          <>
            <h3 className="mt-8 mb-3 text-sm font-semibold">{copy.gallery.blank}</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {SIZE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={cn(CARD, "flex items-center gap-3")}
                  onClick={() => onCreate(makeCanvas("blank", locale, preset))}
                >
                  <span className="flex size-11 shrink-0 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="rounded-xs border-2 border-ink-muted"
                      style={{
                        aspectRatio: `${preset.width} / ${preset.height}`,
                        [preset.width >= preset.height ? "width" : "height"]: "100%",
                      }}
                    />
                  </span>
                  <span>
                    {copy.sizes[preset.id]}
                    <span className="block text-xs font-normal text-ink-muted">
                      {preset.width} × {preset.height}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface-1 p-3">
              {(["width", "height"] as const).map((side) => (
                <label key={side} className={LABEL}>
                  {copy[side]}
                  <NumberInput
                    value={size[side]}
                    min={MIN_CANVAS_SIDE}
                    max={MAX_CANVAS_SIDE}
                    className="mt-0.5 w-28 font-normal"
                    onChange={(value) => setSize({ ...size, [side]: value })}
                  />
                </label>
              ))}
              <Button
                variant="secondary"
                onClick={() => onCreate(makeCanvas("blank", locale, size))}
              >
                <ImagePlus aria-hidden="true" />
                {copy.customSize} ({size.width} × {size.height})
              </Button>
            </div>
            <h3 className="mt-8 mb-3 text-sm font-semibold">{copy.gallery.or}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {examples.map(({ template, canvas, drawn }) => (
                <button
                  key={template}
                  type="button"
                  className={cn(CARD, "flex flex-col justify-between gap-3")}
                  onClick={() => onCreate(canvas)}
                >
                  <span className="flex flex-1 items-center justify-center">
                    <CanvasSvg
                      canvas={drawn}
                      aria-hidden="true"
                      className="max-h-44 w-full overflow-hidden rounded-md"
                    />
                  </span>
                  <span>
                    {copy.templates[template]}
                    <span className="ml-2 text-xs font-normal text-ink-muted">
                      {canvas.width} × {canvas.height}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
