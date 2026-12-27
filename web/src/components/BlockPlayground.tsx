import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Play, Plus, RotateCcw, X } from "lucide-react";
import type { LandingCopy } from "../data/landingData.ts";
import { trackEvent } from "../lib/analytics.ts";
import { BLOCK_COLOURS, blockStyle } from "../lib/blockColours.ts";
import {
  EMPTY_MEMORY,
  PLAYGROUND_STEPS,
  type PlaygroundFields,
  type PlaygroundMemory,
  type PlaygroundOutput,
  type PlaygroundStep,
  commandName,
  runPlayground,
} from "../lib/playground.ts";
import { cn, siteButtonClass } from "../lib/styles.ts";
import { LogoMark } from "./Logo.tsx";

const MEMBER = "Alex";
const FIRST_STEPS: readonly PlaygroundStep[] = ["coins", "reply"];
/** Runs kept in the preview: older ones scroll out of a chat too. */
const MAX_RUNS = 6;

const STEP_COLOURS: Record<PlaygroundStep, string> = {
  coins: BLOCK_COLOURS.variable,
  bonus: BLOCK_COLOURS.variable,
  role: BLOCK_COLOURS.logic,
  announce: BLOCK_COLOURS.action,
  reply: BLOCK_COLOURS.action,
};

interface LoggedRun {
  id: number;
  command: string;
  outputs: PlaygroundOutput[];
}

interface Session {
  memory: PlaygroundMemory;
  runs: LoggedRun[];
}

/** The program as it opens, already run once: the preview shows an answer before any click. */
function firstSession(fields: PlaygroundFields): Session {
  const { memory, outputs } = runPlayground(FIRST_STEPS, fields, MEMBER, EMPTY_MEMORY, () => 0);
  return { memory, runs: [{ id: 0, command: fields.command, outputs }] };
}

/** Mentions drawn the way Discord draws them. */
function MessageText({ text }: { text: string }) {
  const mention = `@${MEMBER}`;
  return text.split(mention).map((part, index) => (
    <span key={index}>
      {index > 0 && (
        <span className="rounded-[3px] bg-[#5865f2]/30 px-0.5 font-medium text-[#c9cdfb]">
          {mention}
        </span>
      )}
      {part}
    </span>
  ));
}

function BotMessage({ name, where, text }: { name: string; where?: string; text: string }) {
  return (
    <div className="flex items-start gap-3">
      <LogoMark size={36} className="rounded-full" />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-1.5 leading-5">
          <span className="font-semibold text-[#f2f3f5]">{name}</span>
          <span className="rounded-[3px] bg-[#5865f2] px-1 py-px text-[10px] leading-4 font-bold text-white">
            APP
          </span>
          {where && <span className="text-xs text-[#b5bac1]">{where}</span>}
        </p>
        <p className="leading-snug [overflow-wrap:anywhere]">
          <MessageText text={text} />
        </p>
      </div>
    </div>
  );
}

/**
 * The landing's product demo, playable in place: a command's blocks with editable fields, more
 * blocks to snap on, and the chat members would see when the command runs.
 */
export function BlockPlayground({ copy }: { copy: LandingCopy["playground"] }) {
  const [steps, setSteps] = useState<readonly PlaygroundStep[]>(FIRST_STEPS);
  const [fields, setFields] = useState<PlaygroundFields>(copy.fields);
  const [session, setSession] = useState<Session>(() => firstSession(copy.fields));
  const logRef = useRef<HTMLDivElement>(null);
  const programRef = useRef<HTMLDivElement>(null);
  // The block being snapped on: it animates in and takes the focus.
  const [added, setAdded] = useState<PlaygroundStep | null>(null);
  const trayId = useId();

  const program = PLAYGROUND_STEPS.filter((step) => steps.includes(step));
  const tray = PLAYGROUND_STEPS.filter((step) => !steps.includes(step));
  const command = fields.command || copy.fields.command;

  useEffect(() => {
    const log = logRef.current;
    if (log) {
      log.scrollTop = log.scrollHeight;
    }
  }, [session]);

  // A snapped block's tray button is gone: the focus follows the block into the program.
  useEffect(() => {
    if (added) {
      programRef.current?.querySelector<HTMLElement>(`[data-step="${added}"] .play-input`)?.focus();
    }
  }, [added]);

  const setField = (name: keyof PlaygroundFields, value: string) => {
    setFields((current) => ({ ...current, [name]: value }));
  };

  const run = () => {
    setSession((current) => {
      const { memory, outputs } = runPlayground(steps, fields, MEMBER, current.memory, Math.random);
      const id = (current.runs.at(-1)?.id ?? 0) + 1;
      return { memory, runs: [...current.runs, { id, command, outputs }].slice(-MAX_RUNS) };
    });
    trackEvent("playground_run", { blocks: program.length });
  };

  const reset = () => {
    setAdded(null);
    setSteps(FIRST_STEPS);
    setFields(copy.fields);
    setSession(firstSession(copy.fields));
  };

  const textField = (name: keyof PlaygroundFields, inputMode: "text" | "numeric" = "text") => (
    <input
      type="text"
      inputMode={inputMode}
      value={fields[name]}
      aria-label={copy.fieldLabels[name]}
      maxLength={inputMode === "numeric" ? 7 : 120}
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => {
        const { value } = event.target;
        setField(
          name,
          name === "command"
            ? commandName(value)
            : inputMode === "numeric"
              ? value.replace(/\D/g, "")
              : value,
        );
      }}
      className="play-input"
    />
  );

  /** A message, on as many lines as the screen makes it take: it holds no line break itself. */
  const messageField = (name: "announce" | "reply") => (
    <textarea
      rows={1}
      value={fields[name]}
      aria-label={copy.fieldLabels[name]}
      maxLength={120}
      autoComplete="off"
      spellCheck={false}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
        }
      }}
      onChange={(event) => setField(name, event.target.value.replace(/\s*\n\s*/g, " "))}
      className="play-input"
    />
  );

  const stepContent: Record<PlaygroundStep, ReactNode> = {
    coins: (
      <>
        <span>{copy.blocks.coins}</span>
        {textField("coins", "numeric")}
      </>
    ),
    bonus: (
      <>
        <span>{copy.blocks.bonus}</span>
        {textField("bonus", "numeric")}
      </>
    ),
    role: (
      <>
        <span>{copy.blocks.role}</span>
        {textField("threshold", "numeric")}
      </>
    ),
    announce: (
      <>
        <span>{copy.blocks.announce}</span>
        {messageField("announce")}
      </>
    ),
    reply: (
      <>
        <span>{copy.blocks.reply}</span>
        {messageField("reply")}
      </>
    ),
  };

  return (
    <div className="site-card overflow-hidden rounded-2xl shadow-[0_30px_80px_rgb(16_14_60/0.4)]">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="lb-canvas flex min-w-0 flex-col">
          <div
            ref={programRef}
            role="group"
            aria-label={copy.programLabel}
            tabIndex={-1}
            className="play-program flex-1 overflow-x-auto px-4 pt-6 pb-8 sm:px-8 sm:pt-8"
          >
            <div
              className="lb lb-hat lb-c max-w-full"
              style={blockStyle(BLOCK_COLOURS.trigger, "transparent")}
            >
              <div className="lb-head text-[15px]!">
                <span>{copy.blocks.when}</span>
                {textField("command")}
                <span>{copy.blocks.used}</span>
              </div>
              <div className="lb-mouth">
                <div className="lb-arm" />
                <div className="lb-inner min-w-0">
                  {program.map((step, index) => {
                    const previous = program[index - 1];
                    const above = previous ? STEP_COLOURS[previous] : BLOCK_COLOURS.trigger;
                    return (
                      <div
                        key={step}
                        data-step={step}
                        className={cn(
                          "play-step lb lb-notched",
                          step === "role" && "lb-c",
                          step === added && "play-snap",
                        )}
                        style={blockStyle(STEP_COLOURS[step], above)}
                      >
                        <div className="lb-head text-[15px]!">
                          {stepContent[step]}
                          <button
                            type="button"
                            className="play-remove"
                            aria-label={copy.remove(copy.names[step])}
                            onClick={() => {
                              setAdded(null);
                              setSteps(steps.filter((item) => item !== step));
                              programRef.current?.focus();
                            }}
                          >
                            <X className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                        {step === "role" && (
                          <>
                            <div className="lb-mouth">
                              <div className="lb-arm" />
                              <div className="lb-inner">
                                <div
                                  className="lb lb-notched"
                                  style={blockStyle(BLOCK_COLOURS.role, STEP_COLOURS.role)}
                                >
                                  <div className="lb-head text-[15px]!">
                                    <span>{copy.blocks.giveRole}</span>
                                    {textField("role")}
                                  </div>
                                </div>
                              </div>
                            </div>
                            <div className="lb-foot" />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="lb-foot" />
            </div>
          </div>

          <div className="border-t border-line-strong bg-white px-4 py-4 sm:px-8">
            <p id={trayId} className="text-sm font-semibold text-ink">
              {tray.length > 0 ? copy.trayTitle : copy.trayEmpty}
            </p>
            {tray.length > 0 && (
              <ul aria-labelledby={trayId} className="mt-3 flex flex-wrap gap-2">
                {tray.map((step) => (
                  <li key={step}>
                    <button
                      type="button"
                      onClick={() => {
                        setAdded(step);
                        setSteps([...steps, step]);
                      }}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-left text-[13px] font-semibold text-white shadow-[inset_0_-2px_0_rgb(0_0_0/0.2)] transition-transform hover:-translate-y-0.5"
                      style={{ backgroundColor: STEP_COLOURS[step] }}
                    >
                      <Plus className="size-4 shrink-0" aria-hidden="true" />
                      {copy.names[step]}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col bg-[#313338] text-[15px] text-[#dbdee1]">
          <div className="flex items-center justify-between gap-3 border-b border-black/30 px-4 py-2.5">
            <p className="font-semibold text-[#f2f3f5]">{copy.previewTitle}</p>
            <button
              type="button"
              onClick={reset}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[13px] text-[#dbdee1] hover:bg-white/10"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {copy.reset}
            </button>
          </div>
          <div
            ref={logRef}
            role="log"
            aria-label={copy.previewTitle}
            tabIndex={0}
            className="play-log flex h-56 flex-col gap-5 overflow-y-auto px-4 py-4 lg:h-0 lg:min-h-72 lg:flex-1"
          >
            {session.runs.map((item) => (
              <div key={item.id} className={cn("space-y-2", item.id > 0 && "play-message")}>
                <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-[#b5bac1]">
                  <span className="font-semibold text-[#f2f3f5]">{MEMBER}</span>
                  {copy.usedCommand}
                  <span className="rounded-[3px] bg-[#5865f2]/30 px-1 font-medium text-[#c9cdfb]">
                    /{item.command}
                  </span>
                </p>
                {item.outputs.map((output) =>
                  output.kind === "role" ? (
                    <p key={output.kind} className="text-[13px] text-[#f0b756]">
                      {copy.roleGiven(MEMBER, output.text)}
                    </p>
                  ) : (
                    <BotMessage
                      key={output.kind}
                      name={copy.botName}
                      where={output.kind === "announce" ? copy.announceChannel : undefined}
                      text={output.text}
                    />
                  ),
                )}
                {item.outputs.every((output) => output.kind === "role") && (
                  <p className="text-[13px] text-[#b5bac1]">{copy.noReply}</p>
                )}
              </div>
            ))}
          </div>
          <div className="border-t border-black/30 p-4">
            <button
              type="button"
              onClick={run}
              className={siteButtonClass("spark", "lg", "w-full [overflow-wrap:anywhere]")}
            >
              <Play aria-hidden="true" />
              {copy.run(command)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
