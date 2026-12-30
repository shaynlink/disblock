import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import * as Blockly from "blockly";
import {
  ArrowLeft,
  ChartNoAxesColumnIncreasing,
  Circle,
  CircleGauge,
  CircleUserRound,
  Copy,
  Image as ImageIcon,
  LoaderCircle,
  type LucideIcon,
  Maximize,
  MousePointer2,
  Pencil,
  Plus,
  Redo2,
  Slash,
  Square,
  SquarePlus,
  Star,
  Trash2,
  Triangle,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { botCanvases, canvasBlocks, setBotCanvases } from "../../blocks/botCanvases.ts";
import {
  type BotCanvas,
  type CanvasElement,
  MAX_CANVAS_ELEMENTS,
  MAX_CANVAS_NAME_LENGTH,
  MAX_CANVASES,
  newId,
  uniqueName,
} from "../../canvas/canvas.ts";
import { CANVAS_COPY, type CanvasCopy, canvasProblemText } from "../../canvas/copy.ts";
import {
  alignTo,
  boundsOf,
  type Clip,
  copyElements,
  moveElement,
  pasteElements,
  type Point,
  reorder,
  unionOf,
} from "../../canvas/edit.ts";
import { CANVAS_PARTS, makePart, type PartId } from "../../canvas/presets.ts";
import { canvasProblems, resolveElement, sampleValues } from "../../canvas/resolve.ts";
import type { Locale } from "../../i18n/locales.ts";
import { cn } from "../../lib/styles.ts";
import { Button, Dialog } from "../ui.tsx";
import { CompactInput, FIELD, type FieldContext } from "./CanvasFields.tsx";
import { CanvasGallery } from "./CanvasGallery.tsx";
import {
  CanvasInspector,
  ElementInspector,
  IconButton,
  type SelectionActions,
  SelectionInspector,
} from "./CanvasInspector.tsx";
import { ArgsPanel, LayersPanel } from "./CanvasPanels.tsx";
import { CanvasStage, type Tool } from "./CanvasStage.tsx";
import { startStudio, studioReducer, TEXT_FIELD_ID } from "./studioState.ts";
import { translated } from "../../i18n/catalog.ts";

const TOOLS: readonly { tool: Tool; icon: LucideIcon; key: string }[] = [
  { tool: "select", icon: MousePointer2, key: "v" },
  { tool: "text", icon: Type, key: "t" },
  { tool: "image", icon: ImageIcon, key: "i" },
  { tool: "rectangle", icon: Square, key: "r" },
  { tool: "ellipse", icon: Circle, key: "o" },
  { tool: "ring", icon: LoaderCircle, key: "a" },
  { tool: "line", icon: Slash, key: "l" },
  { tool: "triangle", icon: Triangle, key: "g" },
  { tool: "star", icon: Star, key: "s" },
  { tool: "pencil", icon: Pencil, key: "p" },
];

const PART_ICONS: Record<PartId, LucideIcon> = {
  bar: ChartNoAxesColumnIncreasing,
  gauge: CircleGauge,
  avatar: CircleUserRound,
};

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
/** The room left around a canvas that fits the window. */
const STAGE_MARGIN = 48;
/** How long after a change the program gets it. */
const SAVE_DELAY = 400;
const PASTE_OFFSET = 20;

/** What was copied last, to paste it in another canvas too. */
let clipboard: Clip | null = null;

function isTyping(target: EventTarget | null): target is HTMLElement {
  return (
    target instanceof HTMLElement &&
    target.matches("textarea, select, input:not([type=color]):not([type=checkbox])")
  );
}

export interface CanvasStudioProps {
  workspace: Blockly.Workspace;
  /** The canvas to open. Without one, or when it is gone, the studio offers to make one. */
  canvasId: string | null;
  /** The block that takes the first canvas made here. */
  blockId: string | null;
  locale: Locale;
  onClose: () => void;
  onAddToProgram: (canvas: BotCanvas) => void;
}

/** The canvas editor, over the whole window. What is drawn goes in the program as it changes. */
export function CanvasStudio({
  workspace,
  canvasId,
  blockId,
  locale,
  onClose,
  onAddToProgram,
}: CanvasStudioProps) {
  const copy = translated(CANVAS_COPY, "canvas", locale);
  const dialog = useRef<HTMLDialogElement>(null);
  // Everything done here is one step to undo among the blocks.
  const [group] = useState(() => Blockly.utils.idGenerator.genUid());
  const [canvases, setCanvases] = useState(() => botCanvases(workspace));
  const [openId, setOpenId] = useState(() =>
    canvases.some(({ id }) => id === canvasId)
      ? canvasId
      : blockId === null
        ? (canvases.at(0)?.id ?? null)
        : null,
  );
  const [waitingBlock, setWaitingBlock] = useState(blockId);
  const opened = canvases.find(({ id }) => id === openId);

  const grouped = useCallback(
    (change: () => void) => {
      const before = Blockly.Events.getGroup();
      Blockly.Events.setGroup(group);
      try {
        change();
      } finally {
        Blockly.Events.setGroup(before);
      }
    },
    [group],
  );

  const save = useCallback(
    (next: readonly BotCanvas[]) => {
      setCanvases(next);
      grouped(() => setBotCanvases(workspace, next));
    },
    [grouped, workspace],
  );

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      element.showModal();
    }
  }, []);

  const create = (canvas: BotCanvas) => {
    const added = {
      ...canvas,
      name: uniqueName(
        canvas.name,
        canvases.map(({ name }) => name),
      ),
    };
    save([...canvases, added]);
    // The block that asked for a canvas takes the first one made.
    if (canvasId === null && waitingBlock !== null) {
      const block = workspace.getBlockById(waitingBlock);
      grouped(() => block?.setFieldValue(added.id, "CANVAS"));
      setWaitingBlock(null);
    }
    setOpenId(added.id);
  };

  return (
    <dialog
      ref={dialog}
      aria-label={copy.title}
      onClose={onClose}
      onCancel={(event) => {
        // Escape closes menus and drops the selection: leaving is a choice of its own.
        if (event.target === event.currentTarget) {
          event.preventDefault();
        }
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none flex-col border-0 bg-surface-0 p-0 text-ink open:flex"
    >
      {opened ? (
        <Workbench
          key={opened.id}
          initial={opened}
          canvases={canvases}
          uses={
            canvasBlocks(workspace).filter((block) => block.getFieldValue("CANVAS") === opened.id)
              .length
          }
          locale={locale}
          onSave={(canvas) =>
            save(botCanvases(workspace).map((known) => (known.id === canvas.id ? canvas : known)))
          }
          onOpen={setOpenId}
          onCreate={create}
          onRemove={() => {
            const next = canvases.filter(({ id }) => id !== opened.id);
            save(next);
            setOpenId(next.at(0)?.id ?? null);
          }}
          onAddToProgram={onAddToProgram}
          onClose={onClose}
        />
      ) : (
        <>
          <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface-1 px-3">
            <Button variant="ghost" size="sm" onClick={onClose}>
              <ArrowLeft aria-hidden="true" />
              {copy.back}
            </Button>
            <h1 className="text-[13px] font-semibold">{copy.title}</h1>
            {canvases.length > 0 && (
              <CanvasSwitch canvases={canvases} openId={null} copy={copy} onOpen={setOpenId} />
            )}
          </header>
          <CanvasGallery
            copy={copy}
            locale={locale}
            isFull={canvases.length >= MAX_CANVASES}
            onCreate={create}
          />
        </>
      )}
    </dialog>
  );
}

const NEW_CANVAS = "new canvas";

function CanvasSwitch({
  canvases,
  openId,
  copy,
  onOpen,
}: {
  canvases: readonly BotCanvas[];
  openId: string | null;
  copy: CanvasCopy;
  onOpen: (id: string | null) => void;
}) {
  return (
    <select
      aria-label={copy.switchLabel}
      value={openId ?? NEW_CANVAS}
      className={cn(FIELD, "max-w-44 cursor-pointer")}
      onChange={(event) => onOpen(event.target.value === NEW_CANVAS ? null : event.target.value)}
    >
      {canvases.map(({ id, name }) => (
        <option key={id} value={id}>
          {name || "…"}
        </option>
      ))}
      <option value={NEW_CANVAS}>{copy.newCanvas}…</option>
    </select>
  );
}

/** One canvas, with the tools to change it. */
function Workbench({
  initial,
  canvases,
  uses,
  locale,
  onSave,
  onOpen,
  onCreate,
  onRemove,
  onAddToProgram,
  onClose,
}: {
  initial: BotCanvas;
  canvases: readonly BotCanvas[];
  /** The number of blocks that send it. */
  uses: number;
  locale: Locale;
  onSave: (canvas: BotCanvas) => void;
  onOpen: (id: string | null) => void;
  onCreate: (canvas: BotCanvas) => void;
  onRemove: () => void;
  onAddToProgram: (canvas: BotCanvas) => void;
  onClose: () => void;
}) {
  const copy = translated(CANVAS_COPY, "canvas", locale);
  const [state, dispatch] = useReducer(studioReducer, initial, startStudio);
  const { canvas, selection } = state;
  const [tool, setTool] = useState<Tool>("select");
  const [isPanning, setPanning] = useState(false);
  const [isScaling, setScaling] = useState(true);
  const [isRemoving, setRemoving] = useState(false);
  const values = useValues(canvas);
  const problems = canvasProblems(canvas);
  const context: FieldContext = { copy, args: canvas.args, values };
  const { scroller, zoom, isFitted, zoomBy, fit } = useZoom(canvas);

  const saved = useRef(initial);
  const latest = useRef({ canvas, onSave });
  useLayoutEffect(() => {
    latest.current = { canvas, onSave };
  });
  const flush = useCallback(() => {
    const { canvas: current, onSave: give } = latest.current;
    if (current !== saved.current) {
      saved.current = current;
      give(current);
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(flush, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [canvas, flush]);

  const edit = (next: BotCanvas, key?: string, chosen?: Iterable<string>) =>
    dispatch({ type: "edit", canvas: next, key, at: Date.now(), selection: chosen });
  const select = (ids: Iterable<string>) => dispatch({ type: "select", ids });
  const editChosen = (change: (element: CanvasElement) => CanvasElement, key?: string) =>
    edit(
      {
        ...canvas,
        elements: canvas.elements.map((element) =>
          selection.has(element.id) && !element.locked ? change(element) : element,
        ),
      },
      key,
    );
  const chosen = canvas.elements.filter(({ id }) => selection.has(id));
  const hasRoom = canvas.elements.length < MAX_CANVAS_ELEMENTS;

  const paste = (clip: Clip, offset: number) => {
    const { canvas: next, added } = pasteElements(canvas, clip, offset);
    edit(next, undefined, added);
  };

  const actions: SelectionActions = {
    onAlign: (edge) => {
      const frames = new Map(
        chosen.map((element) => [element.id, boundsOf(resolveElement(element, values))]),
      );
      const area =
        chosen.length > 1
          ? unionOf([...frames.values()])
          : { x: 0, y: 0, width: canvas.width, height: canvas.height };
      if (area) {
        editChosen((element) => {
          const frame = frames.get(element.id);
          return frame ? moveElement(element, alignTo(frame, area, edge)) : element;
        });
      }
    },
    onReorder: (to) => edit({ ...canvas, elements: reorder(canvas.elements, selection, to) }),
    onDuplicate: () => paste(copyElements(canvas, selection), PASTE_OFFSET),
    onRemove: () =>
      edit({
        ...canvas,
        elements: canvas.elements.filter(({ id, locked }) => locked || !selection.has(id)),
      }),
  };

  const addPart = (part: PartId) => {
    const { elements, args } = makePart(part, canvas);
    paste({ elements, args }, 0);
    setTool("select");
  };

  const leave = (then: () => void) => {
    flush();
    then();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Browser autofill and password managers send "keydown" events without a key.
    if (isRemoving || !event.key) {
      return;
    }
    const key = event.key.toLowerCase();
    const isCommand = event.metaKey || event.ctrlKey;
    if (isCommand && key === "s") {
      // The block editor saves the program: it needs the last changes.
      flush();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      if (isTyping(event.target)) {
        event.target.blur();
      } else if (tool !== "select") {
        setTool("select");
      } else {
        select([]);
      }
      return;
    }
    if (isTyping(event.target)) {
      return;
    }
    const handled = isCommand ? onCommandKey(key, event.shiftKey) : onPlainKey(event, key);
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const onCommandKey = (key: string, isShifted: boolean): boolean => {
    switch (key) {
      case "z":
        dispatch({ type: isShifted ? "redo" : "undo" });
        return true;
      case "y":
        dispatch({ type: "redo" });
        return true;
      case "a":
        select(canvas.elements.filter(({ locked }) => !locked).map(({ id }) => id));
        return true;
      case "c":
      case "x":
        if (chosen.length === 0) {
          return false;
        }
        clipboard = copyElements(canvas, selection);
        if (key === "x") {
          actions.onRemove();
        }
        return true;
      case "v":
        if (clipboard) {
          paste(clipboard, PASTE_OFFSET);
        }
        return true;
      case "d":
        if (chosen.length > 0) {
          actions.onDuplicate();
        }
        return true;
      case "0":
        fit();
        return true;
      case "=":
      case "+":
        zoomBy(1.25);
        return true;
      case "-":
        zoomBy(0.8);
        return true;
      default:
        return false;
    }
  };

  const onPlainKey = (event: KeyboardEvent, key: string): boolean => {
    const arrow = ARROWS[event.key];
    if (arrow && chosen.length > 0) {
      const step = event.shiftKey ? 10 : 1;
      editChosen(
        (element) => moveElement(element, { x: arrow.x * step, y: arrow.y * step }),
        "nudge",
      );
      return true;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && chosen.length > 0) {
      actions.onRemove();
      return true;
    }
    if (key === " " && !(event.target instanceof HTMLButtonElement)) {
      setPanning(true);
      return true;
    }
    if ((key === "[" || key === "]") && chosen.length > 0) {
      actions.onReorder(key === "]" ? "forward" : "backward");
      return true;
    }
    const picked = event.altKey ? undefined : TOOLS.find((candidate) => candidate.key === key);
    if (picked && (picked.tool === "select" || hasRoom)) {
      setTool(picked.tool);
      return true;
    }
    return false;
  };

  // On the document: a click on the canvas gives the focus to nothing in the editor.
  useEffect(() => {
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " ") {
        setPanning(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
    };
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line bg-surface-1 px-3 py-2">
        <Button variant="ghost" size="sm" onClick={() => leave(onClose)}>
          <ArrowLeft aria-hidden="true" />
          {copy.back}
        </Button>
        <span className="mx-1 h-[18px] w-px bg-line" aria-hidden="true" />
        <CanvasSwitch
          canvases={canvases}
          openId={canvas.id}
          copy={copy}
          onOpen={(id) => leave(() => onOpen(id))}
        />
        <CompactInput
          aria-label={copy.nameLabel}
          value={canvas.name}
          maxLength={MAX_CANVAS_NAME_LENGTH}
          className="w-44"
          onChange={(event) => edit({ ...canvas, name: event.target.value }, "name")}
        />
        <IconButton label={copy.newCanvas} icon={Plus} onClick={() => leave(() => onOpen(null))} />
        <IconButton
          label={copy.duplicateCanvas}
          icon={Copy}
          disabled={canvases.length >= MAX_CANVASES}
          onClick={() => leave(() => onCreate({ ...canvas, id: newId() }))}
        />
        <IconButton label={copy.deleteCanvas} icon={Trash2} onClick={() => setRemoving(true)} />
        <span className="mx-1 h-[18px] w-px bg-line" aria-hidden="true" />
        <IconButton
          label={copy.undo}
          icon={Undo2}
          disabled={state.past.length === 0}
          onClick={() => dispatch({ type: "undo" })}
        />
        <IconButton
          label={copy.redo}
          icon={Redo2}
          disabled={state.future.length === 0}
          onClick={() => dispatch({ type: "redo" })}
        />
        <div className="ml-auto flex items-center gap-1.5">
          <IconButton label={copy.zoomOut} icon={ZoomOut} onClick={() => zoomBy(0.8)} />
          <span className="w-10 text-center font-mono text-[11px] text-ink-muted">
            {Math.round(zoom * 100)}%
          </span>
          <IconButton label={copy.zoomIn} icon={ZoomIn} onClick={() => zoomBy(1.25)} />
          <IconButton label={copy.zoomFit} icon={Maximize} aria-pressed={isFitted} onClick={fit} />
          {uses === 0 && (
            <Button
              size="sm"
              title={copy.addToProgramHint}
              onClick={() => leave(() => onAddToProgram(canvas))}
            >
              <SquarePlus aria-hidden="true" />
              {copy.addToProgram}
            </Button>
          )}
        </div>
      </header>
      <div className="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
        <aside className="w-full shrink-0 overflow-y-auto border-line bg-surface-1 max-lg:order-2 max-lg:border-t lg:w-64 lg:border-r">
          <ArgsPanel canvas={canvas} copy={copy} onChange={edit} />
          <LayersPanel
            canvas={canvas}
            selection={selection}
            copy={copy}
            onSelect={select}
            onChange={edit}
          />
        </aside>
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col max-lg:min-h-[60dvh]">
          <div
            role="toolbar"
            aria-label={copy.toolsLabel}
            className="absolute top-3 left-1/2 z-10 flex max-w-[calc(100%-24px)] -translate-x-1/2 gap-0.5 overflow-x-auto rounded-lg border border-line bg-surface-2 p-1 shadow-float"
          >
            {TOOLS.map(({ tool: option, icon, key }) => (
              <IconButton
                key={option}
                label={`${option === "select" ? copy.select : copy.tools[option]} (${key.toUpperCase()})`}
                icon={icon}
                aria-pressed={tool === option}
                disabled={option !== "select" && !hasRoom}
                className={cn(tool === option && "bg-spark text-on-spark hover:bg-spark-hover")}
                onClick={() => setTool(option)}
              />
            ))}
            <span className="mx-1 w-px shrink-0 self-stretch bg-line" aria-hidden="true" />
            <div role="group" aria-label={copy.partsLabel} className="flex gap-0.5">
              {CANVAS_PARTS.map((part) => (
                <IconButton
                  key={part}
                  label={copy.parts[part]}
                  icon={PART_ICONS[part]}
                  disabled={!hasRoom}
                  onClick={() => addPart(part)}
                />
              ))}
            </div>
          </div>
          <div ref={scroller} className="min-h-0 flex-1 overflow-auto">
            <div className="flex min-h-full w-max min-w-full items-center justify-center p-12 pt-16">
              <CanvasStage
                canvas={canvas}
                values={values}
                selection={selection}
                tool={tool}
                zoom={zoom}
                isPanning={isPanning}
                scroller={scroller}
                copy={copy}
                onEdit={edit}
                onSelect={select}
                onToolUsed={() => setTool("select")}
                onOpenText={() =>
                  // Once the inspector shows the element that was just added.
                  requestAnimationFrame(() => {
                    const field = document.getElementById(TEXT_FIELD_ID);
                    if (field instanceof HTMLTextAreaElement) {
                      field.focus();
                      field.select();
                    }
                  })
                }
              />
            </div>
          </div>
          {problems.length > 0 && (
            <div
              role="status"
              className="max-h-28 shrink-0 overflow-y-auto border-t border-line bg-danger-soft px-4 py-2 text-xs text-danger"
            >
              <p className="font-semibold">{copy.problems(problems.length)}</p>
              <ul className="mt-0.5">
                {problems.map((problem, index) => {
                  const text = canvasProblemText(problem, canvas, copy);
                  const elementId = problem.kind === "element" ? problem.elementId : null;
                  return (
                    // oxlint-disable-next-line react/no-array-index-key -- the same problem can be there twice
                    <li key={index}>
                      {elementId ? (
                        <button
                          type="button"
                          className="cursor-pointer text-left underline-offset-2 hover:underline"
                          onClick={() => select([elementId])}
                        >
                          {text}
                        </button>
                      ) : (
                        text
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
        <aside className="w-full shrink-0 overflow-y-auto border-line bg-surface-1 max-lg:order-1 max-lg:border-t lg:w-72 lg:border-l">
          {chosen.length === 0 && (
            <CanvasInspector
              canvas={canvas}
              context={context}
              isScaling={isScaling}
              onScalingChange={setScaling}
              onChange={edit}
            />
          )}
          {chosen.length === 1 && (
            <ElementInspector
              key={chosen[0].id}
              element={chosen[0]}
              context={context}
              actions={actions}
              onChange={(change, what) =>
                edit(
                  {
                    ...canvas,
                    elements: canvas.elements.map((element) =>
                      element.id === chosen[0].id ? { ...element, ...change } : element,
                    ),
                  },
                  `${chosen[0].id} ${what}`,
                )
              }
            />
          )}
          {chosen.length > 1 && (
            <SelectionInspector count={chosen.length} copy={copy} actions={actions} />
          )}
        </aside>
      </div>
      {isRemoving && (
        <Dialog
          open
          title={copy.deleteCanvas}
          onClose={() => setRemoving(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(false)}>
                {copy.cancel}
              </Button>
              <Button variant="destructive" onClick={onRemove}>
                {copy.remove}
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-muted">{copy.confirmDelete(canvas.name, uses)}</p>
        </Dialog>
      )}
    </div>
  );
}

/** The test values. They only change with the arguments, for elements to be drawn once. */
function useValues({ args }: BotCanvas) {
  const [known, setKnown] = useState(() => ({ args, values: sampleValues({ args }) }));
  if (known.args === args) {
    return known.values;
  }
  const values = sampleValues({ args });
  setKnown({ args, values });
  return values;
}

/** How large the canvas is shown. It fits the window until the user zooms. */
function useZoom({ width, height }: Pick<BotCanvas, "width" | "height">) {
  const scroller = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const fitted = Math.min(
    Math.max(
      Math.min(
        (room.width - 2 * STAGE_MARGIN) / width,
        (room.height - 2 * STAGE_MARGIN - 16) / height,
      ),
      MIN_ZOOM,
    ),
    2,
  );
  const zoom = chosen ?? fitted;

  useLayoutEffect(() => {
    const view = scroller.current;
    if (!view) {
      return;
    }
    const observer = new ResizeObserver(() =>
      setRoom({ width: view.offsetWidth, height: view.offsetHeight }),
    );
    observer.observe(view);
    return () => observer.disconnect();
  }, []);

  const current = useRef(zoom);
  /** The place to keep still, as a share of the canvas, and where it is in the window. */
  const anchor = useRef<{ share: Point; at: Point } | null>(null);
  useLayoutEffect(() => {
    current.current = zoom;
    const view = scroller.current;
    const kept = anchor.current;
    anchor.current = null;
    const stage = view?.firstElementChild?.firstElementChild?.getBoundingClientRect();
    if (view && kept && stage) {
      view.scrollBy(
        stage.left + kept.share.x * stage.width - kept.at.x,
        stage.top + kept.share.y * stage.height - kept.at.y,
      );
    }
  }, [zoom]);

  const zoomBy = useCallback((factor: number, at?: Point) => {
    const view = scroller.current;
    const stage = view?.firstElementChild?.firstElementChild?.getBoundingClientRect();
    if (!view || !stage) {
      return;
    }
    const box = view.getBoundingClientRect();
    const still = at ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    anchor.current = {
      at: still,
      share: {
        x: (still.x - stage.left) / stage.width,
        y: (still.y - stage.top) / stage.height,
      },
    };
    setChosen(Math.min(Math.max(current.current * factor, MIN_ZOOM), MAX_ZOOM));
  }, []);

  useEffect(() => {
    const view = scroller.current;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        zoomBy(Math.exp(-event.deltaY / 200), { x: event.clientX, y: event.clientY });
      }
    };
    // React listens passively, which would zoom the page too.
    view?.addEventListener("wheel", onWheel, { passive: false });
    return () => view?.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  return { scroller, zoom, isFitted: chosen === null, zoomBy, fit: () => setChosen(null) };
}
