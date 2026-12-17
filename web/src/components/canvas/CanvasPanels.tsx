import { type MouseEvent, useId, useState } from "react";
import {
  ChevronDown,
  Circle,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LoaderCircle,
  Lock,
  type LucideIcon,
  PenLine,
  Plus,
  Square,
  Trash2,
  Type,
  Unlock,
} from "lucide-react";
import {
  type BotCanvas,
  type CanvasArg,
  isArgName,
  isColor,
  MAX_CANVAS_ARG_NAME_LENGTH,
  MAX_CANVAS_ARGS,
  newId,
  type ShapeType,
  toArgName,
  uniqueName,
} from "../../canvas/canvas.ts";
import { type CanvasCopy, layerName } from "../../canvas/copy.ts";
import { changeArg, moveLayer } from "../../canvas/edit.ts";
import { cn } from "../../lib/styles.ts";
import { MediaPickerButton } from "../cloud/MediaPicker.tsx";
import { CompactInput, LABEL, Section, SelectField } from "./CanvasFields.tsx";
import { IconButton } from "./CanvasInspector.tsx";

/** Changes the canvas. `what` groups the changes in a row that are undone at once. */
type Change = (canvas: BotCanvas, what?: string) => void;

/** A text kept as it is typed, and given when the field is left. */
function NameInput({
  value,
  onCommit,
  ...props
}: {
  value: string;
  onCommit: (value: string) => void;
  "aria-label": string;
  autoFocus?: boolean;
  maxLength?: number;
  className?: string;
  isCode?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <CompactInput
      {...props}
      value={draft ?? value}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
      }}
      onBlur={() => {
        onCommit(draft ?? value);
        setDraft(null);
      }}
    />
  );
}

function ArgRow({
  arg,
  taken,
  copy,
  onChange,
  onRemove,
}: {
  arg: CanvasArg;
  /** The names of the other arguments. */
  taken: readonly string[];
  copy: CanvasCopy;
  onChange: (change: Partial<Omit<CanvasArg, "id">>, what?: string) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  return (
    <li className="rounded-md border border-line bg-surface-2 p-1.5">
      <div className="flex items-center gap-1">
        <NameInput
          aria-label={copy.argName}
          value={arg.name}
          maxLength={MAX_CANVAS_ARG_NAME_LENGTH}
          isCode
          className="w-[84px] shrink-0"
          onCommit={(text) => {
            const name = toArgName(text.trim());
            if (isArgName(name) && name !== arg.name) {
              onChange({ name: uniqueName(name, taken, "_") });
            }
          }}
        />
        {arg.kind === "color" && (
          <input
            type="color"
            aria-label={`${copy.argSample}: ${arg.name}`}
            value={isColor(arg.sample) ? arg.sample.slice(0, 7) : "#5865f2"}
            className="size-7 shrink-0 cursor-pointer rounded-sm border border-line-control bg-surface-2 p-0.5"
            onChange={(event) => onChange({ sample: event.target.value.toUpperCase() }, "sample")}
          />
        )}
        <CompactInput
          aria-label={`${copy.argSample}: ${arg.name}`}
          title={copy.argSample}
          placeholder={copy.argSample}
          type={arg.kind === "number" ? "number" : "text"}
          step="any"
          value={arg.sample}
          onChange={(event) => onChange({ sample: event.target.value }, "sample")}
        />
        {arg.kind === "image" && (
          <MediaPickerButton
            label={`${copy.argSample}: ${arg.name}`}
            onPick={(sample) => onChange({ sample }, "media")}
          />
        )}
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={id}
          aria-label={`${copy.argDefault}, ${copy.argKind}: ${arg.name}`}
          className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-surface-3 hover:text-ink"
          onClick={() => setOpen(!isOpen)}
        >
          <ChevronDown
            aria-hidden="true"
            className={cn("size-3.5 transition-transform", isOpen && "rotate-180")}
          />
        </button>
      </div>
      {isOpen && (
        <div id={id} className="mt-2 space-y-2 px-0.5 pb-0.5">
          <div className="flex items-end gap-1">
            <div className="flex-1">
              <SelectField
                label={copy.argKind}
                value={arg.kind}
                options={copy.argKinds}
                onChange={(kind) => onChange({ kind })}
              />
            </div>
            <IconButton label={copy.removeArg(arg.name)} icon={Trash2} onClick={onRemove} />
          </div>
          <label className={cn("block", LABEL)}>
            {copy.argDefault}
            <CompactInput
              value={arg.default}
              className="mt-0.5 w-full font-normal"
              onChange={(event) => onChange({ default: event.target.value }, "default")}
            />
          </label>
          <p className="text-[11px] leading-4 text-ink-muted">{copy.argDefaultHint}</p>
        </div>
      )}
    </li>
  );
}

export function ArgsPanel({
  canvas,
  copy,
  onChange,
}: {
  canvas: BotCanvas;
  copy: CanvasCopy;
  onChange: Change;
}) {
  const { args } = canvas;
  const add = () => {
    const name = uniqueName(
      "value",
      args.map((arg) => arg.name),
      "_",
    );
    onChange({
      ...canvas,
      args: [...args, { id: newId(), name, kind: "text", default: "", sample: "" }],
    });
  };
  return (
    <Section
      title={copy.argsTitle}
      action={
        <IconButton
          label={copy.addArg}
          icon={Plus}
          disabled={args.length >= MAX_CANVAS_ARGS}
          onClick={add}
        />
      }
    >
      {args.length > 0 && (
        <>
          <div aria-hidden="true" className={cn("flex gap-1 px-2", LABEL)}>
            <span className="w-[84px]">{copy.argName}</span>
            <span>{copy.argSample}</span>
          </div>
          <ul className="space-y-1.5">
            {args.map((arg) => (
              <ArgRow
                key={arg.id}
                arg={arg}
                taken={args.filter(({ id }) => id !== arg.id).map(({ name }) => name)}
                copy={copy}
                onChange={(change, what) =>
                  onChange(changeArg(canvas, arg.id, change), what && `${arg.id} ${what}`)
                }
                onRemove={() =>
                  onChange({ ...canvas, args: args.filter(({ id }) => id !== arg.id) })
                }
              />
            ))}
          </ul>
        </>
      )}
      <p className="text-[11px] leading-4 text-ink-muted">{copy.argsHint}</p>
    </Section>
  );
}

const SHAPE_ICONS: Record<ShapeType, LucideIcon> = {
  text: Type,
  image: ImageIcon,
  rectangle: Square,
  ellipse: Circle,
  arc: LoaderCircle,
  path: PenLine,
};

export function LayersPanel({
  canvas,
  selection,
  copy,
  onSelect,
  onChange,
}: {
  canvas: BotCanvas;
  selection: ReadonlySet<string>;
  copy: CanvasCopy;
  onSelect: (ids: Iterable<string>) => void;
  onChange: Change;
}) {
  const [renamed, setRenamed] = useState<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const { elements } = canvas;
  const change = (id: string, part: Partial<BotCanvas["elements"][number]>) =>
    onChange({
      ...canvas,
      elements: elements.map((element) => (element.id === id ? { ...element, ...part } : element)),
    });
  const select = (event: MouseEvent, id: string) => {
    if (!event.shiftKey && !event.metaKey && !event.ctrlKey) {
      onSelect([id]);
    } else if (selection.has(id)) {
      onSelect([...selection].filter((chosen) => chosen !== id));
    } else {
      onSelect([...selection, id]);
    }
  };
  return (
    <Section title={copy.layersTitle}>
      {elements.length === 0 && (
        <p className="text-[11px] leading-4 text-ink-muted">{copy.layersEmpty}</p>
      )}
      <ul className="-mx-2">
        {elements.toReversed().map((element) => {
          const { id, locked, hidden } = element;
          const Icon = SHAPE_ICONS[element.shape.type];
          const name = layerName(element, copy);
          const isSelected = selection.has(id);
          return (
            <li
              key={id}
              draggable={renamed !== id}
              className={cn(
                "group flex h-8 items-center gap-0.5 rounded-sm pr-0.5",
                isSelected ? "bg-surface-3" : "hover:bg-surface-2",
                target === id && dragged !== id && "outline-2 outline-focus",
                dragged === id && "opacity-50",
              )}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", name);
                setDragged(id);
              }}
              onDragOver={(event) => {
                if (dragged) {
                  event.preventDefault();
                  setTarget(id);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged && dragged !== id) {
                  onChange({ ...canvas, elements: moveLayer(elements, dragged, id) });
                }
              }}
              onDragEnd={() => {
                setDragged(null);
                setTarget(null);
              }}
            >
              {renamed === id ? (
                <NameInput
                  aria-label={copy.renameLayer}
                  autoFocus
                  value={name}
                  maxLength={64}
                  className="mx-1 flex-1"
                  onCommit={(text) => {
                    setRenamed(null);
                    if (text.trim() !== name) {
                      change(id, { name: text.trim() });
                    }
                  }}
                />
              ) : (
                <button
                  type="button"
                  aria-pressed={isSelected}
                  className={cn(
                    "flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 text-left text-xs",
                    hidden ? "text-ink-faint" : "text-ink",
                  )}
                  onClick={(event) => select(event, id)}
                  onDoubleClick={() => setRenamed(id)}
                  onKeyDown={(event) => {
                    if (event.key === "F2") {
                      setRenamed(id);
                    }
                  }}
                >
                  <Icon aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted" />
                  <span className="truncate">{name}</span>
                </button>
              )}
              <IconButton
                label={`${hidden ? copy.show : copy.hide}: ${name}`}
                icon={hidden ? EyeOff : Eye}
                className={cn(
                  "size-6 [&_svg]:size-3.5",
                  !hidden && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                )}
                onClick={() => change(id, { hidden: !hidden })}
              />
              <IconButton
                label={`${locked ? copy.unlock : copy.lock}: ${name}`}
                icon={locked ? Lock : Unlock}
                className={cn(
                  "size-6 [&_svg]:size-3.5",
                  !locked && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                )}
                onClick={() => change(id, { locked: !locked })}
              />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
