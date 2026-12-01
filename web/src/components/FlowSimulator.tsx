import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  Database,
  ListChecks,
  LocateFixed,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import type { ProgramMap } from "../blocks/generate.ts";
import {
  COMMAND_PERMISSION_LABELS,
  simulateHandler,
  type SimValue,
  type SimulationInput,
  type SimulationResult,
} from "../blocks/simulate.ts";
import { triggerLabel } from "../blocks/preview.ts";
import {
  type BotTestScenario,
  type ScenarioEvaluation,
  evaluateScenario,
  loadScenarios,
  saveScenarios,
} from "../blocks/testScenarios.ts";
import type {
  Bot as BotRecord,
  BotResources,
  CommandOption,
  CommandPermission,
  Program,
  Statement,
  Trigger,
} from "../types.ts";
import { type InteractivePreviewActions, MessagePreview } from "./DiscordPreview.tsx";

const SIMULATABLE_PERMISSIONS: CommandPermission[] = [
  "manage_messages",
  "kick_members",
  "ban_members",
  "moderate_members",
  "manage_channels",
  "manage_roles",
  "manage_guild",
  "administrator",
];

function commandRequiredPermission(trigger: Trigger): CommandPermission | null {
  if (
    (trigger.type === "slash_command" ||
      trigger.type === "user_command" ||
      trigger.type === "message_command") &&
    trigger.default_permission &&
    trigger.default_permission !== "everyone"
  ) {
    return trigger.default_permission;
  }
  return null;
}

function triggerOptions(trigger: Trigger): CommandOption[] {
  if (trigger.type === "slash_command" || trigger.type === "slash_subcommand") {
    return trigger.options;
  }
  return [];
}

function parseVariableOverrides(raw: string): Record<string, SimValue> {
  const result: Record<string, SimValue> = {};
  for (const line of raw.split(/\n|,/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    const eq = trimmed.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eq).trim();
    const valRaw = trimmed.slice(eq + 1).trim();
    if (!key) {
      continue;
    }
    if (valRaw === "true") {
      result[key] = true;
    } else if (valRaw === "false") {
      result[key] = false;
    } else if (valRaw !== "" && !Number.isNaN(Number(valRaw))) {
      result[key] = Number(valRaw);
    } else {
      result[key] = valRaw;
    }
  }
  return result;
}

function statementsContainHttpRequest(statements: Statement[]): boolean {
  for (const stmt of statements) {
    if (stmt.type === "http_request") {
      return true;
    }
    if (stmt.type === "if") {
      if (statementsContainHttpRequest(stmt.then) || statementsContainHttpRequest(stmt.else)) {
        return true;
      }
    } else if (stmt.type === "repeat" || stmt.type === "for_each") {
      if (statementsContainHttpRequest(stmt.do)) {
        return true;
      }
    } else if (stmt.type === "cooldown") {
      if (statementsContainHttpRequest(stmt.on_cooldown)) {
        return true;
      }
    }
  }
  return false;
}

function buildInput(params: {
  userName: string;
  userId: string;
  channelName: string;
  roleIds: string[];
  memberPermissions?: CommandPermission[];
  optionValues: Record<string, string>;
  sessionVars: Record<string, SimValue>;
  variablesText: string;
  selectedValue: string;
  modalValues?: Record<string, string>;
  httpStatus?: number;
  httpBody?: string;
}): SimulationInput {
  const mergedOptions: Record<string, string> = { ...params.optionValues };
  if (params.modalValues) {
    for (const [key, value] of Object.entries(params.modalValues)) {
      mergedOptions[`modal.${key}`] = value;
    }
  }
  const status = params.httpStatus ?? 200;
  const body = params.httpBody ?? "";
  let parsedJson: unknown;
  if (body.trim()) {
    try {
      parsedJson = JSON.parse(body);
    } catch {
      parsedJson = undefined;
    }
  }
  return {
    userName: params.userName.trim() || "alice",
    userId: params.userId.trim() || "100000000000000001",
    channelId: "123456789012345678",
    channelName: params.channelName.trim() || "general",
    roleIds: params.roleIds,
    ...(params.memberPermissions && params.memberPermissions.length > 0
      ? { memberPermissions: params.memberPermissions }
      : {}),
    options: mergedOptions,
    variables: {
      ...params.sessionVars,
      ...parseVariableOverrides(params.variablesText),
    },
    selected: params.selectedValue.trim() || "option_1",
    ...(body.trim() || status !== 200
      ? {
          httpResponse: {
            status,
            ok: status >= 200 && status < 300,
            body,
            ...(parsedJson !== undefined ? { json: parsedJson } : {}),
          },
        }
      : {}),
  };
}

/**
 * Interactive dry-run simulator for a generated Disblock program handler.
 * Supports session variable persistence and click-through chaining across buttons, menus, and modals.
 */
export function FlowSimulator({
  bot,
  program,
  programMap,
  resources,
  error,
  initialHandlerIndex = 0,
  autoRunOnMount = false,
  onFocusBlock,
}: {
  bot: BotRecord;
  program: Program | null;
  programMap?: ProgramMap | null;
  resources?: BotResources | null;
  error?: string | null;
  initialHandlerIndex?: number;
  autoRunOnMount?: boolean;
  onFocusBlock?: (blockId: string) => void;
}) {
  const handlers = useMemo(() => program?.handlers ?? [], [program]);
  const [selectedIndex, setSelectedIndex] = useState(initialHandlerIndex);
  const activeIndex = selectedIndex < handlers.length ? selectedIndex : 0;
  const activeHandler = handlers[activeIndex] ?? null;

  const [userName, setUserName] = useState("alice");
  const [userId, setUserId] = useState("100000000000000001");
  const [channelName, setChannelName] = useState("general");
  const [roleIdsText, setRoleIdsText] = useState("");
  const [memberPermissions, setMemberPermissions] = useState<CommandPermission[]>([]);
  const [selectedValue, setSelectedValue] = useState("support");
  const [variablesText, setVariablesText] = useState("");
  const [httpStatusText, setHttpStatusText] = useState("200");
  const [httpBodyText, setHttpBodyText] = useState(
    '{"user":{"name":"Ada"},"items":[{"score":42}]}',
  );
  const [optionValues, setOptionValues] = useState<Record<string, string>>({});
  const [sessionVars, setSessionVars] = useState<Record<string, SimValue>>({});
  const [traceHistory, setTraceHistory] = useState<string[]>(() => {
    if (!autoRunOnMount || !program || !program.handlers[initialHandlerIndex]) {
      return [];
    }
    return [triggerLabel(program.handlers[initialHandlerIndex].trigger)];
  });
  const [traceOpen, setTraceOpen] = useState(true);
  const [scenariosOpen, setScenariosOpen] = useState(false);
  const [scenarios, setScenarios] = useState<BotTestScenario[]>(() => loadScenarios(bot.id));
  const [scenarioName, setScenarioName] = useState("");
  const [scenarioContains, setScenarioContains] = useState("");
  const [evaluations, setEvaluations] = useState<Record<string, ScenarioEvaluation>>({});
  const [chainNotice, setChainNotice] = useState<string | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const [lastRun, setLastRun] = useState<{
    handlerIndex: number;
    result: SimulationResult;
  } | null>(() => {
    if (!autoRunOnMount || !program || !program.handlers[initialHandlerIndex]) {
      return null;
    }
    const simulated = simulateHandler(
      program,
      initialHandlerIndex,
      buildInput({
        userName: "alice",
        userId: "100000000000000001",
        channelName: "general",
        roleIds: [],
        optionValues: {},
        sessionVars: {},
        variablesText: "",
        selectedValue: "support",
      }),
      programMap,
    );
    return { handlerIndex: initialHandlerIndex, result: simulated };
  });

  const availableRoles = useMemo(() => {
    const roles: Array<{ id: string; name: string }> = [];
    for (const guild of resources?.guilds ?? []) {
      for (const role of guild.roles) {
        if (!roles.some((item) => item.id === role.id)) {
          roles.push({ id: role.id, name: role.name });
        }
      }
    }
    return roles.slice(0, 12);
  }, [resources]);

  const activeRoleSet = useMemo(() => {
    const set = new Set<string>();
    for (const part of roleIdsText.split(",")) {
      const trimmed = part.trim();
      if (trimmed) {
        set.add(trimmed);
      }
    }
    return set;
  }, [roleIdsText]);

  const toggleRoleChip = (roleId: string) => {
    const next = new Set(activeRoleSet);
    if (next.has(roleId)) {
      next.delete(roleId);
    } else {
      next.add(roleId);
    }
    setRoleIdsText([...next].join(", "));
  };

  const currentOptions = activeHandler ? triggerOptions(activeHandler.trigger) : [];
  const hasHttpRequests = useMemo(() => {
    if (!program) return false;
    return (
      program.handlers.some((h) => statementsContainHttpRequest(h.actions)) ||
      (program.subflows ?? []).some((s) => statementsContainHttpRequest(s.actions))
    );
  }, [program]);

  const executeHandler = (
    handlerIdx: number,
    overrides?: { selected?: string; modalValues?: Record<string, string>; appendTrace?: boolean },
  ) => {
    if (!program || !handlers[handlerIdx]) {
      return;
    }
    const nextSelected = overrides?.selected ?? selectedValue;
    const parsedStatus = Number.parseInt(httpStatusText, 10);
    const input = buildInput({
      userName,
      userId,
      channelName,
      roleIds: [...activeRoleSet],
      memberPermissions,
      optionValues,
      sessionVars,
      variablesText,
      selectedValue: nextSelected,
      modalValues: overrides?.modalValues,
      httpStatus: Number.isFinite(parsedStatus) ? parsedStatus : 200,
      httpBody: httpBodyText,
    });
    const simulated = simulateHandler(program, handlerIdx, input, programMap);
    setSelectedIndex(handlerIdx);
    setChainNotice(null);
    setLastRun({ handlerIndex: handlerIdx, result: simulated });

    if (simulated.variableWrites.length > 0) {
      setSessionVars((prev) => {
        const next = { ...prev };
        for (const write of simulated.variableWrites) {
          if (write.scope === "member" || write.scope === "server") {
            next[`${write.scope}:${write.name}`] = write.value;
          }
        }
        return next;
      });
    }

    const label = triggerLabel(handlers[handlerIdx].trigger);
    setTraceHistory((prev) => (overrides?.appendTrace ? [...prev.slice(-4), label] : [label]));
    requestAnimationFrame(() => {
      outputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const resetSessionState = () => {
    setSessionVars({});
    setTraceHistory([]);
    setChainNotice(null);
    setLastRun(null);
  };

  const handleSaveScenario = () => {
    if (!program || !activeHandler) {
      return;
    }
    const label = triggerLabel(activeHandler.trigger);
    const scenario: BotTestScenario = {
      id: `${Date.now()}`,
      name: scenarioName.trim() || `Test ${label}`,
      triggerIndex: activeIndex,
      triggerLabel: label,
      input: buildInput({
        userName,
        userId,
        channelName,
        roleIds: [...activeRoleSet],
        memberPermissions,
        optionValues,
        sessionVars,
        variablesText,
        selectedValue,
      }),
      assertion: {
        expectNoError: true,
        ...(scenarioContains.trim() ? { responseContains: scenarioContains.trim() } : {}),
      },
    };
    const next = [...scenarios, scenario];
    setScenarios(next);
    saveScenarios(bot.id, next);
    setScenarioName("");
    setScenarioContains("");
    setEvaluations((prev) => ({
      ...prev,
      [scenario.id]: evaluateScenario(program, scenario, programMap),
    }));
  };

  const handleRunAllScenarios = () => {
    if (!program) {
      return;
    }
    const next: Record<string, ScenarioEvaluation> = {};
    for (const sc of scenarios) {
      next[sc.id] = evaluateScenario(program, sc, programMap);
    }
    setEvaluations(next);
  };

  const handleDeleteScenario = (id: string) => {
    const next = scenarios.filter((item) => item.id !== id);
    setScenarios(next);
    saveScenarios(bot.id, next);
    setEvaluations((prev) => {
      const clone = { ...prev };
      delete clone[id];
      return clone;
    });
  };

  const interactiveActions: InteractivePreviewActions = {
    onButtonClick: (customId) => {
      const idx = handlers.findIndex(
        (handler) => handler.trigger.type === "button_click" && handler.trigger.id === customId,
      );
      if (idx === -1) {
        setChainNotice(
          `No “when button ID ${customId} is clicked” handler found in this workspace yet.`,
        );
        return;
      }
      executeHandler(idx, { appendTrace: true });
    },
    onSelectOption: (customId, value) => {
      setSelectedValue(value);
      const idx = handlers.findIndex(
        (handler) => handler.trigger.type === "select_menu" && handler.trigger.id === customId,
      );
      if (idx === -1) {
        setChainNotice(
          `No “when select menu ID ${customId} is chosen” handler found in this workspace yet.`,
        );
        return;
      }
      executeHandler(idx, { selected: value, appendTrace: true });
    },
    onModalSubmit: (modalId, modalValues) => {
      const idx = handlers.findIndex(
        (handler) => handler.trigger.type === "modal_submit" && handler.trigger.id === modalId,
      );
      if (idx === -1) {
        setChainNotice(
          `No “when modal ID ${modalId || "…"} is submitted” handler found in this workspace yet.`,
        );
        return;
      }
      executeHandler(idx, { modalValues, appendTrace: true });
    },
  };

  if (error) {
    return (
      <div
        className="m-4 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100"
        role="status"
      >
        Fix the incomplete block before running the simulator. {error}
      </div>
    );
  }

  if (!program || handlers.length === 0) {
    return (
      <div className="flex min-h-48 flex-col items-center justify-center px-6 text-center text-sm text-[#b5bac1]">
        <Sparkles className="mb-3 size-7" aria-hidden="true" />
        Add a trigger block with actions to test how your bot responds.
      </div>
    );
  }

  const activeResult = lastRun?.handlerIndex === activeIndex ? lastRun.result : null;
  const sessionEntries = Object.entries(sessionVars);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="space-y-3 border-b border-white/10 p-3.5 text-xs">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="sim-handler-select" className="block font-medium text-[#dbdee1]">
              Trigger to test
            </label>
            {(sessionEntries.length > 0 || traceHistory.length > 0) && (
              <button
                type="button"
                onClick={resetSessionState}
                className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-[#b5bac1] hover:text-white"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                Reset state
              </button>
            )}
          </div>
          <select
            id="sim-handler-select"
            value={activeIndex}
            onChange={(event) => setSelectedIndex(Number(event.target.value))}
            className="h-8 w-full rounded-md border border-white/15 bg-[#111214] px-2.5 text-xs text-[#f2f3f5] outline-none focus:border-[#5865f2]"
          >
            {handlers.map((handler, idx) => (
              <option key={idx} value={idx}>
                {idx + 1}. {triggerLabel(handler.trigger)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[11px] text-[#b5bac1]">User name</span>
            <input
              type="text"
              value={userName}
              onChange={(event) => setUserName(event.target.value)}
              placeholder="alice"
              className="h-7 w-full rounded border border-white/15 bg-[#111214] px-2 text-xs text-[#f2f3f5] outline-none focus:border-[#5865f2]"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] text-[#b5bac1]">Channel name</span>
            <input
              type="text"
              value={channelName}
              onChange={(event) => setChannelName(event.target.value)}
              placeholder="general"
              className="h-7 w-full rounded border border-white/15 bg-[#111214] px-2 text-xs text-[#f2f3f5] outline-none focus:border-[#5865f2]"
            />
          </label>
        </div>

        <div className="space-y-1">
          <label className="block space-y-1">
            <span className="block text-[11px] text-[#b5bac1]">
              User role IDs (comma-separated)
            </span>
            <input
              type="text"
              value={roleIdsText}
              onChange={(event) => setRoleIdsText(event.target.value)}
              placeholder="e.g. 222222222222222222"
              className="h-7 w-full rounded border border-white/15 bg-[#111214] px-2 font-mono text-[11px] text-[#f2f3f5] outline-none focus:border-[#5865f2]"
            />
          </label>
          {availableRoles.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {availableRoles.map((role) => {
                const active = activeRoleSet.has(role.id);
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => toggleRoleChip(role.id)}
                    className={
                      active
                        ? "cursor-pointer rounded bg-[#5865f2] px-1.5 py-0.5 text-[10px] font-medium text-white"
                        : "cursor-pointer rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-[#b5bac1] hover:bg-white/10"
                    }
                  >
                    @{role.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#b5bac1]">
            <span>Simulated member permissions</span>
            {activeHandler && commandRequiredPermission(activeHandler.trigger) && (
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                Requires{" "}
                {COMMAND_PERMISSION_LABELS[commandRequiredPermission(activeHandler.trigger)!]}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {SIMULATABLE_PERMISSIONS.map((perm) => {
              const active = memberPermissions.includes(perm);
              return (
                <button
                  key={perm}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setMemberPermissions((prev) =>
                      prev.includes(perm) ? prev.filter((item) => item !== perm) : [...prev, perm],
                    )
                  }
                  className={
                    active
                      ? "cursor-pointer rounded bg-[#5865f2] px-1.5 py-0.5 text-[10px] font-medium text-white"
                      : "cursor-pointer rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-[#b5bac1] hover:bg-white/10"
                  }
                >
                  {COMMAND_PERMISSION_LABELS[perm]}
                </button>
              );
            })}
          </div>
        </div>

        {currentOptions.length > 0 && (
          <div className="space-y-1.5 rounded-md border border-white/10 bg-[#111214]/70 p-2">
            <p className="text-[11px] font-medium text-[#dbdee1]">Slash options</p>
            <div className="grid grid-cols-2 gap-2">
              {currentOptions.map((option) => (
                <label key={option.name} className="space-y-0.5">
                  <span className="block truncate text-[10px] text-[#b5bac1]">
                    {option.name} ({option.kind})
                  </span>
                  <input
                    type="text"
                    value={optionValues[option.name] ?? ""}
                    onChange={(event) =>
                      setOptionValues((prev) => ({
                        ...prev,
                        [option.name]: event.target.value,
                      }))
                    }
                    placeholder={option.choices?.[0]?.value ?? `Sample ${option.name}`}
                    className="h-7 w-full rounded border border-white/15 bg-[#1e1f22] px-2 text-xs text-[#f2f3f5] outline-none focus:border-[#5865f2]"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[11px] text-[#b5bac1]">Select / User ID</span>
            <input
              type="text"
              value={activeHandler?.trigger.type === "select_menu" ? selectedValue : userId}
              onChange={(event) =>
                activeHandler?.trigger.type === "select_menu"
                  ? setSelectedValue(event.target.value)
                  : setUserId(event.target.value)
              }
              className="h-7 w-full rounded border border-white/15 bg-[#111214] px-2 font-mono text-[11px] text-[#f2f3f5] outline-none focus:border-[#5865f2]"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] text-[#b5bac1]">Variables (k=v)</span>
            <input
              type="text"
              value={variablesText}
              onChange={(event) => setVariablesText(event.target.value)}
              placeholder="member:xp=10, tier=vip"
              className="h-7 w-full rounded border border-white/15 bg-[#111214] px-2 font-mono text-[11px] text-[#f2f3f5] outline-none focus:border-[#5865f2]"
            />
          </label>
        </div>

        {hasHttpRequests && (
          <div className="space-y-1.5 rounded-md border border-white/10 bg-[#111214]/70 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#dbdee1]">
                Mock HTTP response ({`{http.*}`})
              </span>
              <label className="flex items-center gap-1.5 text-[10px] text-[#b5bac1]">
                Status
                <input
                  type="number"
                  min={100}
                  max={599}
                  value={httpStatusText}
                  onChange={(event) => setHttpStatusText(event.target.value)}
                  className="h-6 w-16 rounded border border-white/15 bg-[#1e1f22] px-1.5 font-mono text-[11px] text-[#f2f3f5] outline-none focus:border-[#5865f2]"
                />
              </label>
            </div>
            <textarea
              rows={2}
              value={httpBodyText}
              onChange={(event) => setHttpBodyText(event.target.value)}
              placeholder='{"user":{"name":"Ada"}}'
              className="w-full rounded border border-white/15 bg-[#1e1f22] px-2 py-1 font-mono text-[11px] text-[#f2f3f5] outline-none focus:border-[#5865f2]"
            />
          </div>
        )}

        {sessionEntries.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 rounded border border-white/10 bg-[#111214]/60 px-2 py-1.5 text-[10px] text-[#b5bac1]">
            <span className="font-semibold text-[#dbdee1]">Session:</span>
            {sessionEntries.map(([key, val]) => (
              <span
                key={key}
                className="rounded bg-[#5865f2]/20 px-1.5 py-0.5 font-mono text-[#c9d0ff]"
              >
                {key}={String(val)}
              </span>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => executeHandler(activeIndex)}
          className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#5865f2] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4]"
        >
          <Play className="size-3.5" aria-hidden="true" />
          Run simulation
        </button>

        <div className="rounded-md border border-white/10 bg-[#111214]/60">
          <button
            type="button"
            onClick={() => setScenariosOpen((open) => !open)}
            className="flex w-full cursor-pointer items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-[#dbdee1] hover:bg-white/5"
          >
            <span className="flex items-center gap-1.5">
              <ListChecks className="size-3.5 text-emerald-400" aria-hidden="true" />
              Test suite ({scenarios.length})
            </span>
            <ChevronDown
              className={`size-3.5 transition-transform ${scenariosOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
          {scenariosOpen && (
            <div className="space-y-2 border-t border-white/10 p-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={scenarioName}
                  onChange={(event) => setScenarioName(event.target.value)}
                  placeholder="Scenario name"
                  className="h-7 rounded border border-white/15 bg-[#1e1f22] px-2 text-[11px] text-[#f2f3f5] outline-none focus:border-[#5865f2]"
                />
                <input
                  type="text"
                  value={scenarioContains}
                  onChange={(event) => setScenarioContains(event.target.value)}
                  placeholder="Expect reply contains…"
                  className="h-7 rounded border border-white/15 bg-[#1e1f22] px-2 text-[11px] text-[#f2f3f5] outline-none focus:border-[#5865f2]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveScenario}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-medium text-[#f2f3f5] hover:bg-white/10"
                >
                  <BookmarkPlus className="size-3" aria-hidden="true" />
                  Save test
                </button>
                <button
                  type="button"
                  disabled={scenarios.length === 0}
                  onClick={handleRunAllScenarios}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="size-3" aria-hidden="true" />
                  Run all
                </button>
              </div>
              {scenarios.length > 0 && (
                <ul className="max-h-32 space-y-1 overflow-y-auto">
                  {scenarios.map((sc) => {
                    const ev = evaluations[sc.id];
                    return (
                      <li
                        key={sc.id}
                        className="flex items-start justify-between gap-2 rounded border border-white/10 bg-[#1e1f22] px-2 py-1.5 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {ev ? (
                              ev.passed ? (
                                <CheckCircle2
                                  className="size-3 shrink-0 text-emerald-400"
                                  aria-hidden="true"
                                />
                              ) : (
                                <XCircle
                                  className="size-3 shrink-0 text-rose-400"
                                  aria-hidden="true"
                                />
                              )
                            ) : null}
                            <span className="truncate font-medium text-[#f2f3f5]">{sc.name}</span>
                          </div>
                          {ev && !ev.passed && ev.reasons[0] && (
                            <p className="mt-0.5 text-[10px] text-rose-300">{ev.reasons[0]}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete scenario ${sc.name}`}
                          onClick={() => handleDeleteScenario(sc.id)}
                          className="cursor-pointer text-[#949ba4] hover:text-rose-400"
                        >
                          <Trash2 className="size-3" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      <div ref={outputRef} className="min-h-36">
        {traceHistory.length > 1 && (
          <div className="border-b border-white/10 bg-[#111214]/60 px-3.5 py-1.5 text-[11px] text-[#b5bac1]">
            Chain: {traceHistory.join(" → ")}
          </div>
        )}
        {chainNotice && (
          <div className="m-3 rounded-md border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-xs text-sky-100">
            {chainNotice}
          </div>
        )}

        {!activeResult ? (
          <div className="flex min-h-36 flex-col items-center justify-center px-6 text-center text-xs text-[#b5bac1]">
            <Terminal className="mb-2 size-6 text-[#949ba4]" aria-hidden="true" />
            Adjust sample inputs and click{" "}
            <strong className="mx-1 text-[#f2f3f5]">Run simulation</strong> to trace branches,
            variables, and interactive components.
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {activeResult.error && (
              <div className="m-3 flex items-start gap-2 rounded-md border border-amber-400/30 bg-amber-400/10 p-2.5 text-xs text-amber-100">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{activeResult.error}</span>
              </div>
            )}

            {activeResult.messages.length === 0 && activeResult.actions.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[#b5bac1]">
                This branch completed with no Discord messages or actions.
              </p>
            ) : (
              activeResult.messages.map((message, idx) => (
                <MessagePreview
                  key={`${activeIndex}-${idx}`}
                  message={message}
                  bot={bot}
                  interactiveActions={interactiveActions}
                  onFocusBlock={onFocusBlock}
                />
              ))
            )}

            {activeResult.trace.length > 0 && (
              <div className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => setTraceOpen((open) => !open)}
                  className="flex w-full cursor-pointer items-center justify-between text-[11px] font-semibold tracking-wide text-[#b5bac1] uppercase hover:text-white"
                >
                  <span>Execution trace ({activeResult.trace.length})</span>
                  <ChevronDown
                    className={`size-3.5 transition-transform ${traceOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                {traceOpen && (
                  <ol className="mt-2 space-y-1">
                    {activeResult.trace.map((step, idx) => {
                      const badgeClass =
                        step.outcome === "branch_then"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : step.outcome === "branch_else"
                            ? "bg-amber-500/20 text-amber-300"
                            : step.outcome === "subflow"
                              ? "bg-sky-500/20 text-sky-300"
                              : step.outcome === "error" || step.outcome === "stopped"
                                ? "bg-rose-500/20 text-rose-300"
                                : "bg-white/10 text-[#dbdee1]";
                      return (
                        <li
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded border border-white/10 bg-[#111214]/80 px-2 py-1 text-[11px]"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`shrink-0 rounded px-1 py-0.5 font-mono text-[10px] ${badgeClass}`}
                            >
                              {step.stepType}
                            </span>
                            <span className="truncate text-[#dbdee1]">{step.detail}</span>
                          </div>
                          {step.blockId && onFocusBlock && (
                            <button
                              type="button"
                              onClick={() => onFocusBlock(step.blockId!)}
                              title="Focus block on canvas"
                              className="shrink-0 cursor-pointer text-[#b5bac1] hover:text-white"
                            >
                              <LocateFixed className="size-3" aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            )}

            {activeResult.actions.length > 0 && (
              <div className="space-y-1.5 px-4 py-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#b5bac1] uppercase">
                  <Zap className="size-3 text-amber-300" aria-hidden="true" />
                  Side effects ({activeResult.actions.length})
                </p>
                <ul className="space-y-1">
                  {activeResult.actions.map((action, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 rounded border border-white/10 bg-[#111214]/80 px-2.5 py-1.5 text-xs"
                    >
                      <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[#dbdee1]">
                        {action.type}
                      </span>
                      <span className="min-w-0 break-words text-[#dbdee1]">{action.summary}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeResult.variableWrites.length > 0 && (
              <div className="space-y-1.5 px-4 py-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#b5bac1] uppercase">
                  <Database className="size-3 text-sky-300" aria-hidden="true" />
                  Variable writes ({activeResult.variableWrites.length})
                </p>
                <ul className="space-y-1">
                  {activeResult.variableWrites.map((write, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded border border-white/10 bg-[#111214]/80 px-2.5 py-1 text-xs"
                    >
                      <span className="truncate font-mono text-[11px] text-[#dbdee1]">
                        {write.scope}:{write.name}
                      </span>
                      <span className="shrink-0 rounded bg-[#5865f2]/20 px-1.5 py-0.5 font-mono text-[11px] text-[#c9d0ff]">
                        {String(write.value)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
