import { use, useId, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Info } from "lucide-react";
import { Link } from "react-router";
import {
  CopyButton,
  TOOL_INPUT,
  TOOL_LABEL,
  TOOL_PANEL,
  ToolLayout,
} from "../../components/ToolLayout.tsx";
import { publicRoutePath } from "../../data/publicRoutes.ts";
import type { Locale } from "../../i18n/locales.ts";
import { loadToolsCopy } from "../../data/toolsData.ts";
import {
  DISCORD_BRAND_COLORS,
  DISCORD_ROLE_COLORS,
  DISCORD_THEME_BACKGROUNDS,
  contrastRatio,
  hslToRgb,
  intToRgb,
  normalizeHex,
  parseHslInput,
  parseRgbInput,
  rgbToHsl,
  rgbToInt,
} from "../../discord/colors.ts";
import { colorIntToHex, hexToColorInt } from "../../discord/discordJson.ts";
import { appButtonClass, cn } from "../../lib/styles.ts";

const SLUG = "discord-color-picker";
const DEFAULT_COLOR_INT = 5793266; // #5865F2 Blurple
const DARK_BG = { r: 49, g: 51, b: 56 }; // #313338
const LIGHT_BG = { r: 255, g: 255, b: 255 }; // #FFFFFF

/** `/tools/discord-color-picker`. */
export function ToolPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = use(loadToolsCopy(locale));
  const ui = copy.ui[SLUG];
  const [colorInt, setColorInt] = useState(DEFAULT_COLOR_INT);
  const [typedHex, setTypedHex] = useState<string | null>(null);
  const [typedInt, setTypedInt] = useState<string | null>(null);
  const [typedRgb, setTypedRgb] = useState<string | null>(null);
  const [typedHsl, setTypedHsl] = useState<string | null>(null);
  const [roleSample, setRoleSample] = useState(ui.roleSampleName);
  const ids = {
    picker: useId(),
    hex: useId(),
    int: useId(),
    rgb: useId(),
    hsl: useId(),
    roleSample: useId(),
  };

  const hex = useMemo(() => colorIntToHex(colorInt) ?? "#5865F2", [colorInt]);
  const rgb = useMemo(() => intToRgb(colorInt) ?? { r: 88, g: 101, b: 242 }, [colorInt]);
  const hsl = useMemo(() => rgbToHsl(rgb), [rgb]);

  const rgbFormatted = `${rgb.r}, ${rgb.g}, ${rgb.b}`;
  const hslFormatted = `${hsl.h}, ${hsl.s}%, ${hsl.l}%`;

  const hexInvalid = typedHex !== null && hexToColorInt(typedHex) === null;
  const intInvalid =
    typedInt !== null &&
    (!/^\d+$/.test(typedInt.trim()) ||
      Number(typedInt.trim()) < 0 ||
      Number(typedInt.trim()) > 0xffffff);
  const rgbInvalid = typedRgb !== null && parseRgbInput(typedRgb) === null;
  const hslInvalid = typedHsl !== null && parseHslInput(typedHsl) === null;

  const darkContrast = useMemo(() => contrastRatio(rgb, DARK_BG), [rgb]);
  const lightContrast = useMemo(() => contrastRatio(rgb, LIGHT_BG), [rgb]);

  const selectInt = (value: number) => {
    setColorInt(value);
    setTypedHex(null);
    setTypedInt(null);
    setTypedRgb(null);
    setTypedHsl(null);
  };

  const embedBuilderHref = `${publicRoutePath(locale, "tools/discord-embed-builder")}?color=${hex.slice(1).toLowerCase()}`;

  return (
    <ToolLayout locale={locale} slug={SLUG} copy={copy} signedIn={signedIn}>
      <div className="grid items-start gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]">
        <div className={cn(TOOL_PANEL, "space-y-6")}>
          <h2 className="font-display text-lg font-semibold text-ink">{ui.pickerHeading}</h2>

          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label htmlFor={ids.picker} className={TOOL_LABEL}>
                {ui.colorInputLabel}
              </label>
              <input
                id={ids.picker}
                type="color"
                value={hex}
                onChange={(event) => {
                  const parsed = hexToColorInt(event.target.value);
                  if (parsed !== null) {
                    selectInt(parsed);
                  }
                }}
                className="h-12 w-20 cursor-pointer rounded-md border border-line-strong bg-surface-0 p-1"
              />
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-xs text-ink-faint">{ui.hexLabel}</p>
              <p className="font-mono text-2xl font-bold text-ink">{hex}</p>
              <p className="font-mono text-xs text-ink-muted">{colorInt}</p>
            </div>

            <Link to={embedBuilderHref} className={appButtonClass("default", "default")}>
              {ui.useInEmbedBuilder}
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={ids.hex} className={TOOL_LABEL}>
                  {ui.hexLabel}
                </label>
                <CopyButton
                  text={hex}
                  label={copy.common.copy}
                  copiedLabel={copy.common.copied}
                  className={appButtonClass("ghost", "sm")}
                />
              </div>
              <input
                id={ids.hex}
                type="text"
                value={typedHex ?? hex}
                spellCheck={false}
                aria-invalid={hexInvalid || undefined}
                onChange={(event) => {
                  const raw = event.target.value;
                  setTypedHex(raw);
                  const normalized = normalizeHex(raw);
                  const int = normalized ? hexToColorInt(normalized) : null;
                  if (int !== null) {
                    setColorInt(int);
                    setTypedInt(null);
                    setTypedRgb(null);
                    setTypedHsl(null);
                  }
                }}
                className={cn(TOOL_INPUT, "font-mono")}
              />
              {hexInvalid && <p className="mt-1 text-xs text-danger">{ui.invalidHex}</p>}
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={ids.int} className={TOOL_LABEL}>
                  {ui.intLabel}
                </label>
                <CopyButton
                  text={String(colorInt)}
                  label={copy.common.copy}
                  copiedLabel={copy.common.copied}
                  className={appButtonClass("ghost", "sm")}
                />
              </div>
              <input
                id={ids.int}
                type="text"
                inputMode="numeric"
                value={typedInt ?? String(colorInt)}
                aria-invalid={intInvalid || undefined}
                onChange={(event) => {
                  const raw = event.target.value;
                  setTypedInt(raw);
                  if (/^\d+$/.test(raw.trim())) {
                    const num = Number(raw.trim());
                    if (num >= 0 && num <= 0xffffff) {
                      setColorInt(num);
                      setTypedHex(null);
                      setTypedRgb(null);
                      setTypedHsl(null);
                    }
                  }
                }}
                className={cn(TOOL_INPUT, "font-mono")}
              />
              {intInvalid && <p className="mt-1 text-xs text-danger">{ui.invalidInt}</p>}
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={ids.rgb} className={TOOL_LABEL}>
                  {ui.rgbLabel}
                </label>
                <CopyButton
                  text={`rgb(${rgbFormatted})`}
                  label={copy.common.copy}
                  copiedLabel={copy.common.copied}
                  className={appButtonClass("ghost", "sm")}
                />
              </div>
              <input
                id={ids.rgb}
                type="text"
                value={typedRgb ?? rgbFormatted}
                spellCheck={false}
                aria-invalid={rgbInvalid || undefined}
                onChange={(event) => {
                  const raw = event.target.value;
                  setTypedRgb(raw);
                  const parsed = parseRgbInput(raw);
                  const int = parsed ? rgbToInt(parsed) : null;
                  if (int !== null) {
                    setColorInt(int);
                    setTypedHex(null);
                    setTypedInt(null);
                    setTypedHsl(null);
                  }
                }}
                className={cn(TOOL_INPUT, "font-mono")}
              />
              {rgbInvalid && <p className="mt-1 text-xs text-danger">{ui.invalidRgb}</p>}
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={ids.hsl} className={TOOL_LABEL}>
                  {ui.hslLabel}
                </label>
                <CopyButton
                  text={`hsl(${hslFormatted})`}
                  label={copy.common.copy}
                  copiedLabel={copy.common.copied}
                  className={appButtonClass("ghost", "sm")}
                />
              </div>
              <input
                id={ids.hsl}
                type="text"
                value={typedHsl ?? hslFormatted}
                spellCheck={false}
                aria-invalid={hslInvalid || undefined}
                onChange={(event) => {
                  const raw = event.target.value;
                  setTypedHsl(raw);
                  const parsed = parseHslInput(raw);
                  if (parsed) {
                    const nextInt = rgbToInt(hslToRgb(parsed));
                    if (nextInt !== null) {
                      setColorInt(nextInt);
                      setTypedHex(null);
                      setTypedInt(null);
                      setTypedRgb(null);
                    }
                  }
                }}
                className={cn(TOOL_INPUT, "font-mono")}
              />
              {hslInvalid && <p className="mt-1 text-xs text-danger">{ui.invalidHsl}</p>}
            </div>
          </div>

          <p className="flex items-start gap-2 rounded-lg border border-line bg-surface-0 p-3 text-xs text-ink-muted">
            <Info className="mt-0.5 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
            {ui.roleZeroNote}
          </p>

          <div className="space-y-3 border-t border-line pt-5">
            <h3 className="text-sm font-semibold text-ink">{ui.brandHeading}</h3>
            <div className="flex flex-wrap gap-2">
              {DISCORD_BRAND_COLORS.map((swatch) => {
                const name = ui.swatchNames[swatch.id] ?? swatch.id;
                const active = colorInt === swatch.int;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={ui.swatchLabel(name, swatch.hex, swatch.int)}
                    onClick={() => selectInt(swatch.int)}
                    className={cn(
                      "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors",
                      active
                        ? "border-spark-edge bg-surface-0 text-ink ring-2 ring-spark-edge/40"
                        : "border-line bg-surface-0/60 text-ink-muted hover:border-line-strong hover:text-ink",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-4 shrink-0 rounded-full border border-white/20"
                      style={{ backgroundColor: swatch.hex, forcedColorAdjust: "none" }}
                    />
                    <span className="font-medium">{name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 border-t border-line pt-5">
            <h3 className="text-sm font-semibold text-ink">{ui.roleHeading}</h3>
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
              {DISCORD_ROLE_COLORS.map((swatch) => {
                const name = ui.swatchNames[swatch.id] ?? swatch.id;
                const active = colorInt === swatch.int;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={ui.swatchLabel(name, swatch.hex, swatch.int)}
                    onClick={() => selectInt(swatch.int)}
                    className={cn(
                      "h-9 w-full rounded-md border border-white/15 ring-offset-2 ring-offset-surface-1 transition-transform hover:scale-105",
                      active && "ring-2 ring-spark-edge",
                    )}
                    style={{ backgroundColor: swatch.hex, forcedColorAdjust: "none" }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        <section
          aria-labelledby="color-preview-heading"
          className={cn(TOOL_PANEL, "space-y-5 lg:sticky lg:top-24")}
        >
          <h2 id="color-preview-heading" className="font-display text-lg font-semibold text-ink">
            {ui.previewHeading}
          </h2>

          <div>
            <label htmlFor={ids.roleSample} className={TOOL_LABEL}>
              {ui.roleNameLabel}
            </label>
            <input
              id={ids.roleSample}
              type="text"
              value={roleSample}
              onChange={(event) => setRoleSample(event.target.value)}
              className={TOOL_INPUT}
            />
          </div>

          <ThemePreviewCard
            themeLabel={ui.darkThemeLabel}
            background={DISCORD_THEME_BACKGROUNDS.dark}
            embedBackground={DISCORD_THEME_BACKGROUNDS.darkEmbed}
            textColor="#DBDEE1"
            headingColor="#FFFFFF"
            hex={hex}
            roleName={roleSample || ui.roleSampleName}
            author={ui.embedSampleAuthor}
            title={ui.embedSampleTitle}
            body={ui.embedSampleBody}
            contrast={darkContrast}
            ui={ui}
          />

          <ThemePreviewCard
            themeLabel={ui.lightThemeLabel}
            background={DISCORD_THEME_BACKGROUNDS.light}
            embedBackground={DISCORD_THEME_BACKGROUNDS.lightEmbed}
            textColor="#2E3338"
            headingColor="#060607"
            hex={hex}
            roleName={roleSample || ui.roleSampleName}
            author={ui.embedSampleAuthor}
            title={ui.embedSampleTitle}
            body={ui.embedSampleBody}
            contrast={lightContrast}
            ui={ui}
          />
        </section>
      </div>
    </ToolLayout>
  );
}

function ThemePreviewCard({
  themeLabel,
  background,
  embedBackground,
  textColor,
  headingColor,
  hex,
  roleName,
  author,
  title,
  body,
  contrast,
  ui,
}: {
  themeLabel: string;
  background: string;
  embedBackground: string;
  textColor: string;
  headingColor: string;
  hex: string;
  roleName: string;
  author: string;
  title: string;
  body: string;
  contrast: number;
  ui: {
    contrastLabel: (ratio: string) => string;
    contrastPass: string;
    contrastLargeOnly: string;
    contrastFail: string;
  };
}) {
  const ratioText = contrast.toFixed(2);
  const statusText =
    contrast >= 4.5 ? ui.contrastPass : contrast >= 3 ? ui.contrastLargeOnly : ui.contrastFail;
  const pass = contrast >= 4.5;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-ink-muted">{themeLabel}</span>
        <span
          className={cn(
            "inline-flex items-center gap-1 font-mono",
            pass ? "text-spark-ink" : contrast >= 3 ? "text-warning" : "text-danger",
          )}
        >
          {pass ? (
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="size-3.5" aria-hidden="true" />
          )}
          {ui.contrastLabel(ratioText)} · {statusText}
        </span>
      </div>
      <div
        className="rounded-lg border border-line p-4"
        style={{ backgroundColor: background, color: textColor, forcedColorAdjust: "none" }}
      >
        <p className="text-sm font-semibold">
          <span style={{ color: hex }}>{roleName}</span>{" "}
          <span className="text-xs font-normal opacity-75">{author}</span>
        </p>
        <div
          className="mt-2.5 rounded border-l-4 p-3 text-xs"
          style={{
            backgroundColor: embedBackground,
            borderLeftColor: hex,
            color: textColor,
          }}
        >
          <p className="font-semibold" style={{ color: headingColor }}>
            {title}
          </p>
          <p className="mt-1 opacity-90">{body}</p>
        </div>
      </div>
    </div>
  );
}
