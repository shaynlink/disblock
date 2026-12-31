import type { ReactNode } from "react";
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  type LucideIcon,
  Trash2,
} from "lucide-react";
import {
  type Align,
  ALIGNS,
  type BotCanvas,
  BOUNDS,
  type CanvasElement,
  extraCanvasUnits,
  MAX_CANVAS_SIDE,
  MIN_CANVAS_SIDE,
  type Shape,
} from "../../canvas/canvas.ts";
import { type CanvasCopy, elementProblemText, layerName } from "../../canvas/copy.ts";
import { type Edge, EDGES, type Layering, resizeCanvas } from "../../canvas/edit.ts";
import { templatePieces } from "../../canvas/formula.ts";
import { SIZE_PRESETS } from "../../canvas/presets.ts";
import { isCanvasImage } from "../../canvas/resolve.ts";
import { mediaId } from "../../lib/media.ts";
import { cn } from "../../lib/styles.ts";
import { ChosenMedia, MediaPickerButton } from "../cloud/MediaPicker.tsx";
import { Segmented, Switch } from "../ui.tsx";
import {
  ColorField,
  ConditionField,
  type FieldContext,
  LABEL,
  MeasureField,
  NumberInput,
  PaintField,
  Section,
  SelectField,
  TemplateField,
} from "./CanvasFields.tsx";
import { TEXT_FIELD_ID } from "./studioState.ts";

const EDGE_ICONS: Record<Edge, LucideIcon> = {
  left: AlignStartVertical,
  center: AlignCenterVertical,
  right: AlignEndVertical,
  top: AlignStartHorizontal,
  middle: AlignCenterHorizontal,
  bottom: AlignEndHorizontal,
};

const LAYERING_ICONS: Record<Layering, LucideIcon> = {
  front: ArrowUpToLine,
  forward: ArrowUp,
  backward: ArrowDown,
  back: ArrowDownToLine,
};
const LAYERINGS = Object.keys(LAYERING_ICONS) as Layering[];

const ALIGN_ICONS: Record<Align, LucideIcon> = {
  start: AlignLeft,
  center: AlignCenter,
  end: AlignRight,
};
const VERTICAL_ALIGN_ICONS: Record<Align, LucideIcon> = {
  start: AlignVerticalJustifyStart,
  center: AlignVerticalJustifyCenter,
  end: AlignVerticalJustifyEnd,
};

export function IconButton({
  label,
  icon: Icon,
  className,
  ...props
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  "aria-pressed"?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cn(
        "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-surface-3 hover:text-ink disabled:pointer-events-none disabled:opacity-40",
        className,
      )}
      {...props}
    >
      <Icon aria-hidden="true" className="size-4" />
    </button>
  );
}

/** What can be done with the selected elements, whatever they are. */
export interface SelectionActions {
  onAlign: (edge: Edge) => void;
  onReorder: (to: Layering) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

function Arrange({ copy, actions }: { copy: CanvasCopy; actions: SelectionActions }) {
  return (
    <>
      <div role="group" aria-label={copy.alignLabel} className="flex justify-between">
        {EDGES.map((edge) => (
          <IconButton
            key={edge}
            label={copy.edges[edge]}
            icon={EDGE_ICONS[edge]}
            onClick={() => actions.onAlign(edge)}
          />
        ))}
      </div>
      <div className="flex justify-between">
        {LAYERINGS.map((to) => (
          <IconButton
            key={to}
            label={copy.layering[to]}
            icon={LAYERING_ICONS[to]}
            onClick={() => actions.onReorder(to)}
          />
        ))}
        <IconButton label={copy.duplicate} icon={Copy} onClick={actions.onDuplicate} />
        <IconButton label={copy.remove} icon={Trash2} onClick={actions.onRemove} />
      </div>
    </>
  );
}

/** A part of the look that can be turned off. */
function Optional({
  title,
  isOn,
  onToggle,
  children,
}: {
  title: string;
  isOn: boolean;
  onToggle: (isOn: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Section title={title} action={<Switch label={title} checked={isOn} onChange={onToggle} />}>
      {isOn && children}
    </Section>
  );
}

function AlignField({
  label,
  value,
  names,
  icons,
  onChange,
}: {
  label: string;
  value: Align;
  names: Record<Align, string>;
  icons: Record<Align, LucideIcon>;
  onChange: (align: Align) => void;
}) {
  return (
    <Segmented
      label={label}
      value={value}
      onChange={onChange}
      options={ALIGNS.map((align) => {
        const Icon = icons[align];
        return {
          value: align,
          title: names[align],
          label: (
            <>
              <Icon aria-hidden="true" />
              <span className="sr-only">{names[align]}</span>
            </>
          ),
        };
      })}
    />
  );
}

function ShapeFields({
  shape,
  context,
  onChange,
}: {
  shape: Shape;
  context: FieldContext;
  onChange: (shape: Shape, what: string) => void;
}) {
  const { copy } = context;
  const radius = (value: Extract<Shape, { type: "rectangle" | "image" }>) => (
    <MeasureField
      label={copy.radius}
      value={value.radius}
      min={0}
      context={context}
      onChange={(next) => onChange({ ...value, radius: next }, "radius")}
    />
  );
  switch (shape.type) {
    case "text":
      return (
        <>
          <TemplateField
            id={TEXT_FIELD_ID}
            label={copy.text}
            value={shape.text}
            hint={copy.textHint}
            multiline
            context={context}
            onChange={(text) => onChange({ ...shape, text }, "text")}
          />
          <div className="grid grid-cols-2 gap-2">
            <SelectField
              label={copy.font}
              value={shape.font}
              options={copy.fonts}
              onChange={(font) => onChange({ ...shape, font }, "font")}
            />
            <MeasureField
              label={copy.size}
              value={shape.size}
              min={BOUNDS.fontSize[0]}
              max={BOUNDS.fontSize[1]}
              context={context}
              onChange={(size) => onChange({ ...shape, size }, "size")}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AlignField
              label={copy.alignLabel}
              value={shape.align}
              names={copy.aligns}
              icons={ALIGN_ICONS}
              onChange={(align) => onChange({ ...shape, align }, "align")}
            />
            <AlignField
              label={copy.alignLabel}
              value={shape.vertical_align}
              names={copy.verticalAligns}
              icons={VERTICAL_ALIGN_ICONS}
              onChange={(align) => onChange({ ...shape, vertical_align: align }, "vertical")}
            />
          </div>
          <Switch
            label={copy.bold}
            checked={shape.bold}
            onChange={(bold) => onChange({ ...shape, bold }, "bold")}
          >
            {copy.bold}
          </Switch>
        </>
      );
    case "image": {
      const isFixed = !templatePieces(shape.url).some(({ kind }) => kind === "formula");
      const media = mediaId(shape.url);
      return (
        <>
          {media ? (
            <div className="grid gap-1">
              <span className={LABEL}>{copy.url}</span>
              <ChosenMedia
                id={media}
                label={copy.url}
                onRemove={() => onChange({ ...shape, url: "" }, "media")}
              />
            </div>
          ) : (
            <TemplateField
              label={copy.url}
              value={shape.url}
              hint={copy.urlHint}
              args={context.args.filter(({ kind }) => kind === "image")}
              problem={
                isFixed && shape.url !== "" && !isCanvasImage(shape.url)
                  ? elementProblemText({ kind: "image", value: shape.url }, copy)
                  : null
              }
              context={context}
              onChange={(url) => onChange({ ...shape, url }, "url")}
            />
          )}
          <MediaPickerButton onPick={(url) => onChange({ ...shape, url }, "media")} />
          <div className="grid grid-cols-2 gap-2">
            <SelectField
              label={copy.mask}
              value={shape.mask}
              options={copy.masks}
              onChange={(mask) => onChange({ ...shape, mask }, "mask")}
            />
            <SelectField
              label={copy.fit}
              value={shape.fit}
              options={copy.fits}
              onChange={(fit) => onChange({ ...shape, fit }, "fit")}
            />
            {shape.mask === "rectangle" && radius(shape)}
          </div>
        </>
      );
    }
    case "rectangle":
      return <div className="grid grid-cols-2 gap-2">{radius(shape)}</div>;
    case "arc":
      return (
        <>
          <div className="grid grid-cols-2 gap-2">
            {(["start", "sweep", "thickness"] as const).map((part) => (
              <MeasureField
                key={part}
                label={copy.arc[part]}
                value={shape[part]}
                min={part === "thickness" ? 0 : undefined}
                context={context}
                onChange={(value) => onChange({ ...shape, [part]: value }, part)}
              />
            ))}
          </div>
          <Switch
            label={copy.arc.rounded}
            checked={shape.rounded}
            onChange={(rounded) => onChange({ ...shape, rounded }, "rounded")}
          >
            {copy.arc.rounded}
          </Switch>
        </>
      );
    case "path":
      return (
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Switch
            label={copy.smooth}
            checked={shape.smooth}
            onChange={(smooth) => onChange({ ...shape, smooth }, "smooth")}
          >
            {copy.smooth}
          </Switch>
          <Switch
            label={copy.closed}
            checked={shape.closed}
            onChange={(closed) => onChange({ ...shape, closed }, "closed")}
          >
            {copy.closed}
          </Switch>
        </div>
      );
    case "ellipse":
      return null;
  }
}

export function ElementInspector({
  element,
  context,
  actions,
  onChange,
}: {
  element: CanvasElement;
  context: FieldContext;
  actions: SelectionActions;
  /** `what` names the property, for changes to it in a row to be undone at once. */
  onChange: (change: Partial<CanvasElement>, what: string) => void;
}) {
  const { copy } = context;
  const { shape, stroke, shadow } = element;
  return (
    <>
      <Section title={layerName(element, copy)}>
        <Arrange copy={copy} actions={actions} />
        <ShapeFields
          shape={shape}
          context={context}
          onChange={(next, what) => onChange({ shape: next }, `shape ${what}`)}
        />
      </Section>
      <Section title={copy.position}>
        <div className="grid grid-cols-2 gap-2">
          {(["x", "y", "width", "height"] as const).map((side) => (
            <MeasureField
              key={side}
              label={copy[side]}
              value={element[side]}
              min={side === "width" || side === "height" ? 0 : undefined}
              context={context}
              onChange={(value) => onChange({ [side]: value }, side)}
            />
          ))}
          <MeasureField
            label={`${copy.rotation} (°)`}
            value={element.rotation}
            context={context}
            onChange={(rotation) => onChange({ rotation }, "rotation")}
          />
          <MeasureField
            label={`${copy.opacity} (%)`}
            value={element.opacity}
            min={0}
            max={100}
            context={context}
            onChange={(opacity) => onChange({ opacity }, "opacity")}
          />
        </div>
      </Section>
      <Section title={copy.fill}>
        <PaintField
          label={copy.fill}
          paint={element.fill}
          context={context}
          onChange={(fill) => onChange({ fill }, "fill")}
        />
      </Section>
      {shape.type !== "arc" && (
        <Optional
          title={copy.stroke}
          isOn={stroke !== null}
          onToggle={(isOn) =>
            onChange({ stroke: isOn ? { color: "#FFFFFF", width: 4 } : null }, "stroke toggle")
          }
        >
          {stroke && (
            <>
              <ColorField
                label={copy.color}
                value={stroke.color}
                context={context}
                onChange={(color) => onChange({ stroke: { ...stroke, color } }, "stroke color")}
              />
              <MeasureField
                label={copy.strokeWidth}
                value={stroke.width}
                min={BOUNDS.stroke[0]}
                max={BOUNDS.stroke[1]}
                context={context}
                onChange={(width) => onChange({ stroke: { ...stroke, width } }, "stroke width")}
              />
            </>
          )}
        </Optional>
      )}
      <Optional
        title={copy.shadow}
        isOn={shadow !== null}
        onToggle={(isOn) =>
          onChange(
            { shadow: isOn ? { color: "#00000080", x: 0, y: 6, blur: 16 } : null },
            "shadow toggle",
          )
        }
      >
        {shadow && (
          <>
            <ColorField
              label={copy.color}
              value={shadow.color}
              context={context}
              onChange={(color) => onChange({ shadow: { ...shadow, color } }, "shadow color")}
            />
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["x", copy.shadowX, "shadowOffset"],
                  ["y", copy.shadowY, "shadowOffset"],
                  ["blur", copy.blur, "blur"],
                ] as const
              ).map(([part, label, bound]) => (
                <MeasureField
                  key={part}
                  label={label}
                  value={shadow[part]}
                  min={BOUNDS[bound][0]}
                  max={BOUNDS[bound][1]}
                  context={context}
                  onChange={(value) =>
                    onChange({ shadow: { ...shadow, [part]: value } }, `shadow ${part}`)
                  }
                />
              ))}
            </div>
          </>
        )}
      </Optional>
      <Optional
        title={copy.visibility}
        isOn={element.visible_if !== null}
        onToggle={(isOn) => onChange({ visible_if: isOn ? "1" : null }, "visible toggle")}
      >
        <ConditionField
          value={element.visible_if ?? ""}
          context={context}
          onChange={(formula) => onChange({ visible_if: formula }, "visible")}
        />
      </Optional>
    </>
  );
}

export function SelectionInspector({
  count,
  copy,
  actions,
}: {
  count: number;
  copy: CanvasCopy;
  actions: SelectionActions;
}) {
  return (
    <Section title={copy.selected(count)}>
      <Arrange copy={copy} actions={actions} />
    </Section>
  );
}

const CUSTOM_SIZE = "custom";

export function CanvasInspector({
  canvas,
  context,
  isScaling,
  onScalingChange,
  onChange,
}: {
  canvas: BotCanvas;
  context: FieldContext;
  /** Whether the content follows the size. */
  isScaling: boolean;
  onScalingChange: (isScaling: boolean) => void;
  onChange: (canvas: BotCanvas, what: string) => void;
}) {
  const { copy } = context;
  const { width, height, background } = canvas;
  const preset = SIZE_PRESETS.find((size) => size.width === width && size.height === height);
  const sizes: Record<string, string> = { [CUSTOM_SIZE]: copy.customSize };
  for (const size of SIZE_PRESETS) {
    sizes[size.id] = `${copy.sizes[size.id]} (${size.width} × ${size.height})`;
  }
  const units = extraCanvasUnits(canvas);
  const resize = (nextWidth: number, nextHeight: number) =>
    onChange(resizeCanvas(canvas, nextWidth, nextHeight, isScaling), "size");
  const sides = [
    { label: copy.width, value: width, onSide: (side: number) => resize(side, height) },
    { label: copy.height, value: height, onSide: (side: number) => resize(width, side) },
  ];
  return (
    <>
      <Section title={copy.imageTitle}>
        <SelectField<string>
          label={copy.size}
          value={preset?.id ?? CUSTOM_SIZE}
          options={sizes}
          onChange={(id) => {
            const chosen = SIZE_PRESETS.find((size) => size.id === id);
            if (chosen) {
              resize(chosen.width, chosen.height);
            }
          }}
        />
        <div className="grid grid-cols-2 gap-2">
          {sides.map(({ label, value, onSide }) => (
            <label key={label} className={LABEL}>
              {label}
              <NumberInput
                isLazy
                value={value}
                min={MIN_CANVAS_SIDE}
                max={MAX_CANVAS_SIDE}
                className="mt-0.5 w-full font-normal"
                onChange={onSide}
              />
            </label>
          ))}
        </div>
        <p className="text-[11px] leading-4 text-ink-muted">
          {units === 0 ? copy.includedSize : copy.extraUnits(units)}
        </p>
        <Switch label={copy.scaleContent} checked={isScaling} onChange={onScalingChange}>
          {copy.scaleContent}
        </Switch>
      </Section>
      <Section title={copy.background}>
        <PaintField
          label={copy.fill}
          paint={background}
          context={context}
          onChange={(paint) => onChange({ ...canvas, background: paint }, "background")}
        />
      </Section>
      <Section title={copy.formulaHelp}>
        <dl className="space-y-2">
          {copy.formulaExamples.map(({ formula, meaning }) => (
            <div key={formula}>
              <dt className="font-mono text-[11px] leading-4 break-words text-ink">{formula}</dt>
              <dd className="text-[11px] leading-4 text-ink-muted">{meaning}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}
