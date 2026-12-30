import { SAMPLE_FEED } from "../blocks/feeds.ts";
import { type ReactNode, useMemo, useRef, useState } from "react";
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
  Route,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import type { ProgramMap } from "../blocks/generate.ts";
import { nestedStatements } from "../blocks/nestedStatements.ts";
import {
  answerConfirmation,
  commandPermissionLabel,
  simulateHandler,
  type SimValue,
  type SimulationInput,
  type SimulationResult,
  turnPage,
} from "../blocks/simulate.ts";
import type { SimWarnings } from "../blocks/simulateWarnings.ts";
import { commandOptions } from "../blocks/autocomplete.ts";
import { type OwnButton, parseOwnButton } from "../blocks/ownButtons.ts";
import { triggerLabel } from "../blocks/preview.ts";
import type { Watermark } from "../blocks/watermark.ts";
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
  CommandPermission,
  Program,
  Trigger,
  Statement,
} from "../types.ts";
import type { InteractivePreviewActions } from "./DiscordMessageView.tsx";
import { MessagePreview } from "./DiscordPreview.tsx";
import { SELECT_CLASS, cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { useSay } from "../lib/useSay.ts";
import { stepName } from "../blocks/stepNames.ts";
import { optionKindWord } from "../blocks/wording.ts";
import { Button, Notice } from "./ui.tsx";
import { Tag } from "./Tag.tsx";

type DockTab = "trace" | "effects" | "variables" | "tests";

const FIELD_LABEL = "block text-[11px] font-medium text-ink-muted";
const FIELD =
  "h-7 w-full rounded-sm border border-line-control bg-surface-2 px-2 text-xs text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-focus";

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

/** Whether these statements, or those inside them, hold one of a type. */
function holdsStatement(statements: Statement[], type: Statement["type"]): boolean {
  return statements.some(
    (statement) =>
      statement.type === type ||
      nestedStatements(statement).some((branch) => holdsStatement(branch, type)),
  );
}

function programHolds(program: Program | null, type: Statement["type"]): boolean {
  return [...(program?.handlers ?? []), ...(program?.subflows ?? [])].some(({ actions }) =>
    holdsStatement(actions, type),
  );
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
  warnings: SimWarnings;
  selectedValue: string;
  modalValues?: Record<string, string>;
  httpStatus?: number;
  feedXml?: string;
  httpBody?: string;
  webhook?: {
    name?: string;
    body?: string;
    headersText?: string;
    queryText?: string;
  };
  watermark?: Watermark | null;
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
  let webhookInput: SimulationInput["webhook"];
  if (params.webhook) {
    const headers: Record<string, string> = {};
    for (const line of (params.webhook.headersText ?? "").split(/[\n,]/)) {
      const colon = line.indexOf(":");
      if (colon > 0) {
        const k = line.slice(0, colon).trim();
        const v = line.slice(colon + 1).trim();
        if (k) headers[k] = v;
      }
    }
    const query: Record<string, string> = {};
    for (const pair of (params.webhook.queryText ?? "").split("&")) {
      const eq = pair.indexOf("=");
      if (eq > 0) {
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (k) query[k] = v;
      }
    }
    const wBody = params.webhook.body ?? "";
    let wJson: unknown;
    if (wBody.trim()) {
      try {
        wJson = JSON.parse(wBody);
      } catch {
        wJson = undefined;
      }
    }
    webhookInput = {
      name: params.webhook.name || "orders",
      method: "POST",
      body: wBody,
      ...(wJson !== undefined ? { json: wJson } : {}),
      headers,
      query,
    };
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
    ...(params.feedXml !== undefined ? { feedXml: params.feedXml } : {}),
    warnings: params.warnings,
    selected: params.selectedValue.trim() || "option_1",
    ...(params.watermark ? { watermark: params.watermark } : {}),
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
    ...(webhookInput ? { webhook: webhookInput } : {}),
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
  watermark = null,
}: {
  bot: BotRecord;
  program: Program | null;
  programMap?: ProgramMap | null;
  resources?: BotResources | null;
  error?: string | null;
  initialHandlerIndex?: number;
  autoRunOnMount?: boolean;
  onFocusBlock?: (blockId: string) => void;
  /** The watermark the bot's plan adds to its embeds. */
  watermark?: Watermark | null;
}) {
  const handlers = useMemo(() => program?.handlers ?? [], [program]);
  const { locale } = useI18n();
  const say = useSay();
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
  const [feedXml, setFeedXml] = useState<string>(SAMPLE_FEED);
  const [httpBodyText, setHttpBodyText] = useState(
    '{"user":{"name":"Ada"},"items":[{"score":42}]}',
  );
  const [webhookBodyText, setWebhookBodyText] = useState(
    '{"event":"order.created","order":{"id":"ord_42"}}',
  );
  const [webhookHeadersText, setWebhookHeadersText] = useState("x-webhook-event: order.created");
  const [webhookQueryText, setWebhookQueryText] = useState("");
  const [optionValues, setOptionValues] = useState<Record<string, string>>({});
  const [sessionVars, setSessionVars] = useState<Record<string, SimValue>>({});
  const [sessionWarnings, setSessionWarnings] = useState<SimWarnings>({});
  const [traceHistory, setTraceHistory] = useState<string[]>(() => {
    if (!autoRunOnMount || !program || !program.handlers[initialHandlerIndex]) {
      return [];
    }
    return [triggerLabel(program.handlers[initialHandlerIndex].trigger)];
  });
  const [contextOpen, setContextOpen] = useState(false);
  const [dockTab, setDockTab] = useState<DockTab>("trace");
  const [dockOpen, setDockOpen] = useState(true);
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
        warnings: {},
        selectedValue: "support",
        watermark,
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

  const currentOptions = activeHandler
    ? (commandOptions(handlers, activeHandler.trigger) ?? [])
    : [];
  const hasHttpRequests = useMemo(() => programHolds(program, "http_request"), [program]);
  const usesFeed = useMemo(
    () => activeHandler?.trigger.type === "rss_item" || programHolds(program, "rss_read"),
    [activeHandler, program],
  );
  const isWebhookTrigger = activeHandler?.trigger.type === "webhook_received";

  const executeHandler = (
    handlerIdx: number,
    overrides?: {
      selected?: string;
      modalValues?: Record<string, string>;
      appendTrace?: boolean;
    },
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
      warnings: sessionWarnings,
      selectedValue: nextSelected,
      modalValues: overrides?.modalValues,
      httpStatus: Number.isFinite(parsedStatus) ? parsedStatus : 200,
      feedXml: usesFeed ? feedXml : undefined,
      httpBody: httpBodyText,
      ...(activeHandler?.trigger.type === "webhook_received"
        ? {
            webhook: {
              name: activeHandler.trigger.name,
              body: webhookBodyText,
              headersText: webhookHeadersText,
              queryText: webhookQueryText,
            },
          }
        : {}),
      watermark,
    });
    const simulated = simulateHandler(program, handlerIdx, input, programMap);
    showRun(handlerIdx, simulated, overrides?.appendTrace ?? false);
  };

  const showRun = (handlerIdx: number, simulated: SimulationResult, appendTrace: boolean) => {
    setSelectedIndex(handlerIdx);
    setChainNotice(null);
    setLastRun({ handlerIndex: handlerIdx, result: simulated });

    setSessionWarnings(simulated.warnings);
    if (simulated.variableWrites.length > 0) {
      setSessionVars((prev) => {
        const next = { ...prev };
        for (const write of simulated.variableWrites) {
          if (write.scope === "member" || write.scope === "server" || write.scope === "bot") {
            next[`${write.scope}:${write.name}`] = write.value;
          }
        }
        return next;
      });
    }

    const label = triggerLabel(handlers[handlerIdx].trigger, locale);
    setTraceHistory((prev) => (appendTrace ? [...prev.slice(-4), label] : [label]));
    requestAnimationFrame(() => {
      outputRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  const resetSessionState = () => {
    setSessionVars({});
    setSessionWarnings({});
    setTraceHistory([]);
    setChainNotice(null);
    setLastRun(null);
  };

  const handleSaveScenario = () => {
    if (!program || !activeHandler) {
      return;
    }
    const label = triggerLabel(activeHandler.trigger, locale);
    const scenario: BotTestScenario = {
      id: `${Date.now()}`,
      name: scenarioName.trim() || say("Test {label}", "Test de {label}", { label }),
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
        warnings: sessionWarnings,
        selectedValue,
        feedXml: usesFeed ? feedXml : undefined,
        ...(activeHandler.trigger.type === "webhook_received"
          ? {
              webhook: {
                name: activeHandler.trigger.name,
                body: webhookBodyText,
                headersText: webhookHeadersText,
                queryText: webhookQueryText,
              },
            }
          : {}),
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

  /** Click one of the buttons that Disblock answers itself. */
  const answerOwnButton = (button: OwnButton) => {
    if (!program || !lastRun) {
      return;
    }
    const { handlerIndex, result } = lastRun;
    if (button.type === "page") {
      setLastRun({
        handlerIndex,
        result: turnPage(result, button.message, button.page, watermark),
      });
    } else if (result.waiting) {
      const answered = answerConfirmation(program, result.waiting, button.confirmed, programMap);
      showRun(handlerIndex, answered, true);
    }
  };

  const interactiveActions: InteractivePreviewActions = {
    onButtonClick: (customId) => {
      const own = parseOwnButton(customId);
      if (own) {
        answerOwnButton(own);
        return;
      }
      const idx = handlers.findIndex(
        (handler) => handler.trigger.type === "button_click" && handler.trigger.id === customId,
      );
      if (idx === -1) {
        setChainNotice(
          say(
            "No “when button {customId} is clicked” handler found in this workspace yet.",
            "Aucun déclencheur « quand le bouton {customId} est cliqué » dans cet éditeur pour l'instant.",
            { customId },
          ),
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
          say(
            "No “when a choice is made in menu {customId}” handler found in this workspace yet.",
            "Aucun déclencheur « quand un choix est fait dans le menu {customId} » dans cet éditeur pour l'instant.",
            { customId },
          ),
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
          say(
            "No “when form {value} is submitted” handler found in this workspace yet.",
            "Aucun déclencheur « quand le formulaire {value} est envoyé » dans cet éditeur pour l'instant.",
            { value: modalId || "…" },
          ),
        );
        return;
      }
      executeHandler(idx, { modalValues, appendTrace: true });
    },
  };

  if (error) {
    return (
      <div className="p-4">
        <Notice
          tone="warning"
          title={say("Fix the incomplete block first", "Corrigez d'abord le bloc incomplet")}
        >
          {say(
            "The simulator runs the compiled program.",
            "Le simulateur exécute le programme compilé.",
          )}{" "}
          {error}
        </Notice>
      </div>
    );
  }

  if (!program || handlers.length === 0) {
    return (
      <div className="flex min-h-48 flex-1 flex-col items-center justify-center px-6 text-center text-[13px] text-ink-muted">
        <Sparkles className="mb-3 size-6 text-ink-faint" aria-hidden="true" />
        {say(
          "Add a trigger block with actions to test how your bot responds.",
          "Ajoutez un bloc déclencheur avec des actions pour tester la réponse de votre bot.",
        )}
      </div>
    );
  }

  const activeResult = lastRun?.handlerIndex === activeIndex ? lastRun.result : null;
  const sessionEntries = [
    ...Object.entries(sessionVars),
    ...Object.entries(sessionWarnings).flatMap(([member, warnings]): [string, number][] =>
      warnings.length > 0 ? [[`warnings:${member}`, warnings.length]] : [],
    ),
  ];
  const requiredPermission = activeHandler
    ? commandRequiredPermission(activeHandler.trigger)
    : null;
  const usesSelectValue = activeHandler?.trigger.type === "select_menu";
  const contextSummary = [
    userName.trim() || "alice",
    `#${channelName.trim() || "general"}`,
    say(
      "{count, plural, one {# role} other {# roles}}",
      "{count, plural, one {# rôle} other {# rôles}}",
      {
        count: activeRoleSet.size,
      },
    ),
    say(
      "{count, plural, one {# permission} other {# permissions}}",
      "{count, plural, one {# permission} other {# permissions}}",
      { count: memberPermissions.length },
    ),
    ...(sessionEntries.length > 0
      ? [
          say("{count} saved", "{count, plural, one {# conservée} other {# conservées}}", {
            count: sessionEntries.length,
          }),
        ]
      : []),
  ].join(" · ");

  const dockTabs: Array<{ id: DockTab; label: string; count: number; icon: typeof Zap }> = [
    {
      id: "trace",
      label: say("Trace", "Étapes"),
      count: activeResult?.trace.length ?? 0,
      icon: Route,
    },
    {
      id: "effects",
      label: say("Effects", "Effets"),
      count: activeResult?.actions.length ?? 0,
      icon: Zap,
    },
    {
      id: "variables",
      label: say("Variables", "Variables"),
      count: (activeResult?.variableWrites.length ?? 0) + sessionEntries.length,
      icon: Database,
    },
    { id: "tests", label: say("Tests", "Tests"), count: scenarios.length, icon: ListChecks },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="max-h-[50%] shrink-0 space-y-2.5 overflow-y-auto border-b border-line p-3 text-xs">
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1 space-y-1">
            <span className={FIELD_LABEL}>{say("Trigger to test", "Déclencheur à tester")}</span>
            <select
              id="sim-handler-select"
              value={activeIndex}
              onChange={(event) => setSelectedIndex(Number(event.target.value))}
              className={cn(SELECT_CLASS, "h-[30px] w-full text-xs")}
            >
              {handlers.map((handler, idx) => (
                <option key={idx} value={idx}>
                  {idx + 1}. {triggerLabel(handler.trigger, locale)}
                </option>
              ))}
            </select>
          </label>
          <Button size="sm" className="h-[30px]" onClick={() => executeHandler(activeIndex)}>
            <Play />
            {say("Run simulation", "Lancer la simulation")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-[30px] w-[30px] px-0"
            onClick={resetSessionState}
            disabled={sessionEntries.length === 0 && traceHistory.length === 0 && !lastRun}
            aria-label={say("Reset session state", "Réinitialiser la session")}
            title={say("Reset session state", "Réinitialiser la session")}
          >
            <RotateCcw />
          </Button>
        </div>

        {currentOptions.length > 0 && (
          <fieldset className="space-y-1.5">
            <legend className={FIELD_LABEL}>
              {say("Command options", "Options de la commande")}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {currentOptions.map((option) => (
                <label key={option.name} className="space-y-1">
                  <span className="block truncate text-[11px] text-ink-muted">
                    {option.name} ({say(option.kind, optionKindWord(option.kind))})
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
                    placeholder={
                      option.choices?.[0]?.value ??
                      say("Sample {optionName}", "Exemple de {optionName}", {
                        optionName: option.name,
                      })
                    }
                    className={FIELD}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="rounded-md border border-line bg-surface-0">
          <button
            type="button"
            aria-expanded={contextOpen}
            onClick={() => setContextOpen((open) => !open)}
            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-surface-2"
          >
            <SlidersHorizontal className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
            <span className="shrink-0 font-medium text-ink">{say("Context", "Contexte")}</span>
            <span className="min-w-0 flex-1 truncate text-[11px] text-ink-muted">
              {contextSummary}
            </span>
            {requiredPermission && !memberPermissions.includes(requiredPermission) && (
              <Tag tone="warning">
                {say("Needs", "Demande")} {commandPermissionLabel(requiredPermission, locale)}
              </Tag>
            )}
            <ChevronDown
              className={cn(
                "size-3.5 shrink-0 text-ink-muted transition-transform",
                contextOpen && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
          {contextOpen && (
            <div className="space-y-2.5 border-t border-line p-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className={FIELD_LABEL}>{say("User name", "Nom de l'utilisateur")}</span>
                  <input
                    type="text"
                    value={userName}
                    onChange={(event) => setUserName(event.target.value)}
                    placeholder="alice"
                    className={FIELD}
                  />
                </label>
                <label className="space-y-1">
                  <span className={FIELD_LABEL}>{say("Channel name", "Nom du salon")}</span>
                  <input
                    type="text"
                    value={channelName}
                    onChange={(event) => setChannelName(event.target.value)}
                    placeholder={say("general", "général")}
                    className={FIELD}
                  />
                </label>
                <label className="space-y-1">
                  <span className={FIELD_LABEL}>
                    {usesSelectValue
                      ? say("Selected value", "Valeur choisie")
                      : say("User ID", "ID de l'utilisateur")}
                  </span>
                  <input
                    type="text"
                    value={usesSelectValue ? selectedValue : userId}
                    onChange={(event) =>
                      usesSelectValue
                        ? setSelectedValue(event.target.value)
                        : setUserId(event.target.value)
                    }
                    className={cn(FIELD, "font-mono text-[11px]")}
                  />
                </label>
                <label className="space-y-1">
                  <span className={FIELD_LABEL}>
                    {say("Variables (k=v)", "Variables (clé=valeur)")}
                  </span>
                  <input
                    type="text"
                    value={variablesText}
                    onChange={(event) => setVariablesText(event.target.value)}
                    placeholder="member:xp=10, tier=vip"
                    className={cn(FIELD, "font-mono text-[11px]")}
                  />
                </label>
              </div>

              <div className="space-y-1">
                <label className="block space-y-1">
                  <span className={FIELD_LABEL}>
                    {say("Role IDs (comma-separated)", "ID des rôles (séparés par des virgules)")}
                  </span>
                  <input
                    type="text"
                    value={roleIdsText}
                    onChange={(event) => setRoleIdsText(event.target.value)}
                    placeholder="e.g. 222222222222222222"
                    className={cn(FIELD, "font-mono text-[11px]")}
                  />
                </label>
                {availableRoles.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {availableRoles.map((role) => (
                      <ChipToggle
                        key={role.id}
                        active={activeRoleSet.has(role.id)}
                        onClick={() => toggleRoleChip(role.id)}
                      >
                        @{role.name}
                      </ChipToggle>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <span className={FIELD_LABEL}>
                  {say("Member permissions", "Permissions du membre")}
                </span>
                <div className="flex flex-wrap gap-1">
                  {SIMULATABLE_PERMISSIONS.map((perm) => (
                    <ChipToggle
                      key={perm}
                      active={memberPermissions.includes(perm)}
                      onClick={() =>
                        setMemberPermissions((prev) =>
                          prev.includes(perm)
                            ? prev.filter((item) => item !== perm)
                            : [...prev, perm],
                        )
                      }
                    >
                      {commandPermissionLabel(perm, locale)}
                    </ChipToggle>
                  ))}
                </div>
              </div>

              {usesFeed && (
                <label className="block space-y-1.5">
                  <span className={FIELD_LABEL}>RSS / Atom · XML</span>
                  <textarea
                    rows={4}
                    value={feedXml}
                    onChange={(event) => setFeedXml(event.target.value)}
                    className={cn(FIELD, "h-auto py-1 font-mono text-[11px]")}
                  />
                </label>
              )}
              {isWebhookTrigger && (
                <div className="space-y-1.5">
                  <span className={FIELD_LABEL}>
                    {say("Mock incoming webhook", "Webhook reçu simulé")} ({`{webhook.*}`})
                  </span>
                  <textarea
                    rows={2}
                    aria-label={say("Mock webhook JSON body", "Corps JSON du webhook simulé")}
                    value={webhookBodyText}
                    onChange={(event) => setWebhookBodyText(event.target.value)}
                    placeholder='{"event":"order.created"}'
                    className={cn(FIELD, "h-auto py-1 font-mono text-[11px]")}
                  />
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    <input
                      type="text"
                      aria-label={say("Mock webhook headers", "En-têtes du webhook simulé")}
                      value={webhookHeadersText}
                      onChange={(event) => setWebhookHeadersText(event.target.value)}
                      placeholder="x-github-event: push"
                      className={cn(FIELD, "font-mono text-[11px]")}
                    />
                    <input
                      type="text"
                      aria-label={say("Mock webhook query", "Paramètres d'URL du webhook simulé")}
                      value={webhookQueryText}
                      onChange={(event) => setWebhookQueryText(event.target.value)}
                      placeholder="source=checkout"
                      className={cn(FIELD, "font-mono text-[11px]")}
                    />
                  </div>
                </div>
              )}

              {hasHttpRequests && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={FIELD_LABEL}>
                      {say("Mock HTTP response", "Réponse HTTP simulée")} ({`{http.*}`})
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                      {say("Status", "Statut")}
                      <input
                        type="number"
                        min={100}
                        max={599}
                        value={httpStatusText}
                        onChange={(event) => setHttpStatusText(event.target.value)}
                        className={cn(FIELD, "h-6 w-16 font-mono text-[11px]")}
                      />
                    </label>
                  </div>
                  <textarea
                    rows={2}
                    value={httpBodyText}
                    onChange={(event) => setHttpBodyText(event.target.value)}
                    placeholder='{"user":{"name":"Ada"}}'
                    className={cn(FIELD, "h-auto py-1 font-mono text-[11px]")}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <section
        aria-label={say("Simulated conversation", "Conversation simulée")}
        ref={outputRef}
        className="min-h-[160px] flex-1 overflow-y-auto bg-[#313338] text-[#dbdee1]"
      >
        {traceHistory.length > 1 && (
          <p className="border-b border-white/10 px-4 py-1.5 text-[11px] text-[#b5bac1]">
            {say("Chain:", "Enchaînement :")} {traceHistory.join(" → ")}
          </p>
        )}
        {chainNotice && (
          <p className="m-3 rounded-md border border-[#5865f2]/40 bg-[#5865f2]/15 px-3 py-2 text-xs text-[#dbdee1]">
            {chainNotice}
          </p>
        )}
        {!activeResult ? (
          <div className="flex h-full min-h-40 flex-col items-center justify-center px-6 text-center text-xs text-[#b5bac1]">
            <Terminal className="mb-2 size-5 text-[#949ba4]" aria-hidden="true" />
            {say(
              "Press Run to see how the bot replies, then click its buttons and menus to follow the flow.",
              "Lancez la simulation pour voir la réponse du bot, puis cliquez sur ses boutons et menus pour suivre le flux.",
            )}
          </div>
        ) : (
          <>
            {activeResult.error && (
              <p className="m-3 flex items-start gap-2 rounded-md border border-[#f0b232]/40 bg-[#f0b232]/10 p-2.5 text-xs text-[#f2f3f5]">
                <AlertTriangle
                  className="mt-0.5 size-3.5 shrink-0 text-[#f0b232]"
                  aria-hidden="true"
                />
                <span>{activeResult.error}</span>
              </p>
            )}
            {activeResult.webhookResponse && (
              <div className="m-3 rounded-md border border-white/10 bg-[#2b2d31] p-2.5 text-xs">
                <div className="mb-1 flex items-center justify-between font-mono text-[11px] text-[#949ba4]">
                  <span>{say("Webhook HTTP response", "Réponse HTTP du webhook")}</span>
                  <span className="rounded-xs bg-[#1e1f22] px-1.5 py-0.5 text-[#f2f3f5]">
                    HTTP {activeResult.webhookResponse.status}
                  </span>
                </div>
                {activeResult.webhookResponse.body && (
                  <pre className="overflow-x-auto font-mono text-[11px] text-[#dbdee1]">
                    {activeResult.webhookResponse.body}
                  </pre>
                )}
              </div>
            )}
            {activeResult.messages.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[#b5bac1]">
                {activeResult.actions.length > 0
                  ? say(
                      "This branch completed with no Discord messages — see Effects below.",
                      "Cette branche s'est terminée sans message Discord : voir Effets ci-dessous.",
                    )
                  : say(
                      "This branch completed with no Discord messages.",
                      "Cette branche s'est terminée sans message Discord.",
                    )}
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
          </>
        )}
      </section>

      <section
        aria-label={say("Debug", "Débogage")}
        className={cn(
          "flex shrink-0 flex-col border-t border-line bg-surface-1",
          dockOpen && "h-[38%] min-h-[150px]",
        )}
      >
        <div className="flex items-center gap-1 border-b border-line px-2">
          <div
            role="tablist"
            aria-label={say("Debug panels", "Panneaux de débogage")}
            className="flex min-w-0 flex-1 gap-0.5"
          >
            {dockTabs.map((tab) => {
              const Icon = tab.icon;
              const active = dockOpen && dockTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`${tab.label} (${tab.count})`}
                  onClick={() => {
                    setDockTab(tab.id);
                    setDockOpen(true);
                  }}
                  className={cn(
                    "relative inline-flex h-8 cursor-pointer items-center gap-1.5 px-2 text-xs font-medium transition-colors",
                    active
                      ? "text-ink after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:rounded-t-[2px] after:bg-spark-ink"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  {tab.label}
                  {tab.count > 0 && (
                    <span className="rounded-xs bg-surface-3 px-1 font-mono text-[10px] leading-4 text-ink-muted">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setDockOpen((open) => !open)}
            aria-expanded={dockOpen}
            aria-label={
              dockOpen
                ? say("Collapse debug panel", "Replier le panneau de débogage")
                : say("Expand debug panel", "Déplier le panneau de débogage")
            }
            title={
              dockOpen
                ? say("Collapse debug panel", "Replier le panneau de débogage")
                : say("Expand debug panel", "Déplier le panneau de débogage")
            }
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-surface-3 hover:text-ink"
          >
            <ChevronDown
              className={cn("size-3.5 transition-transform", !dockOpen && "rotate-180")}
              aria-hidden="true"
            />
          </button>
        </div>

        {dockOpen && (
          <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-2.5 text-xs">
            {dockTab === "trace" &&
              (activeResult && activeResult.trace.length > 0 ? (
                <ol className="space-y-1">
                  {activeResult.trace.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex items-center gap-2 rounded-sm border border-line bg-surface-0 px-2 py-1 text-[11px]"
                    >
                      <span className="w-4 shrink-0 text-right font-mono text-[10px] text-ink-faint">
                        {idx + 1}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-xs px-1 py-0.5 font-mono text-[10px]",
                          traceBadgeClass(step.outcome),
                        )}
                      >
                        {stepName(step.stepType, locale)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-ink">{step.detail}</span>
                      {step.blockId && onFocusBlock && (
                        <button
                          type="button"
                          onClick={() => onFocusBlock(step.blockId!)}
                          aria-label={say(
                            "Focus block on canvas",
                            "Montrer le bloc dans l'éditeur",
                          )}
                          title={say("Focus block on canvas", "Montrer le bloc dans l'éditeur")}
                          className="shrink-0 cursor-pointer text-ink-muted hover:text-ink"
                        >
                          <LocateFixed className="size-3" aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <DockEmpty>
                  {say(
                    "Run a simulation to trace each block it goes through.",
                    "Lancez une simulation pour suivre chaque bloc traversé.",
                  )}
                </DockEmpty>
              ))}

            {dockTab === "effects" &&
              (activeResult && activeResult.actions.length > 0 ? (
                <ul className="space-y-1">
                  {activeResult.actions.map((action, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 rounded-sm border border-line bg-surface-0 px-2 py-1.5"
                    >
                      <span className="shrink-0 rounded-xs bg-warning-soft px-1.5 py-0.5 font-mono text-[10px] text-warning">
                        {stepName(action.type, locale)}
                      </span>
                      <span className="min-w-0 break-words text-ink">{action.summary}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <DockEmpty>
                  {say(
                    "Kicks, role changes, channel edits and other Discord side effects show up here.",
                    "Les expulsions, changements de rôle, modifications de salon et autres effets dans Discord s'affichent ici.",
                  )}
                </DockEmpty>
              ))}

            {dockTab === "variables" &&
              (activeResult?.variableWrites.length || sessionEntries.length ? (
                <div className="space-y-2.5">
                  {activeResult && activeResult.variableWrites.length > 0 && (
                    <ul
                      className="space-y-1"
                      aria-label={say("Variable writes", "Variables écrites")}
                    >
                      {activeResult.variableWrites.map((write, idx) => (
                        <li
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded-sm border border-line bg-surface-0 px-2 py-1"
                        >
                          <span className="truncate font-mono text-[11px] text-ink">
                            {write.scope}:{write.name}
                          </span>
                          <span className="shrink-0 rounded-xs bg-info-soft px-1.5 py-0.5 font-mono text-[11px] text-info">
                            {String(write.value)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {sessionEntries.length > 0 && (
                    <div className="space-y-1">
                      <p className={FIELD_LABEL}>
                        {say("Kept between runs", "Conservées entre les exécutions")}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {sessionEntries.map(([key, val]) => (
                          <span
                            key={key}
                            className="rounded-xs bg-info-soft px-1.5 py-0.5 font-mono text-[11px] text-info"
                          >
                            {key}={String(val)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <DockEmpty>
                  {say(
                    "Variables written by a run, and what is kept between runs: member or server values, and warnings.",
                    "Les variables écrites par une exécution, et ce qui est conservé entre les exécutions : valeurs de membre ou de serveur, et avertissements.",
                  )}
                </DockEmpty>
              ))}

            {dockTab === "tests" && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={scenarioName}
                    onChange={(event) => setScenarioName(event.target.value)}
                    placeholder={say("Scenario name", "Nom du scénario")}
                    aria-label={say("Scenario name", "Nom du scénario")}
                    className={FIELD}
                  />
                  <input
                    type="text"
                    value={scenarioContains}
                    onChange={(event) => setScenarioContains(event.target.value)}
                    placeholder={say("Expect reply contains…", "La réponse doit contenir…")}
                    aria-label={say("Expected reply text", "Texte de réponse attendu")}
                    className={FIELD}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={handleSaveScenario}
                  >
                    <BookmarkPlus />
                    {say("Save current inputs", "Enregistrer ces valeurs")}
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1"
                    disabled={scenarios.length === 0}
                    onClick={handleRunAllScenarios}
                  >
                    <Play />
                    {say("Run all", "Tout lancer")}
                  </Button>
                </div>
                {scenarios.length > 0 && (
                  <ul className="space-y-1">
                    {scenarios.map((sc) => {
                      const ev = evaluations[sc.id];
                      return (
                        <li
                          key={sc.id}
                          className="flex items-start justify-between gap-2 rounded-sm border border-line bg-surface-0 px-2 py-1.5 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {ev &&
                                (ev.passed ? (
                                  <CheckCircle2
                                    className="size-3 shrink-0 text-spark-ink"
                                    aria-label={say("Check passed", "Vérification réussie")}
                                  />
                                ) : (
                                  <XCircle
                                    className="size-3 shrink-0 text-danger"
                                    aria-label={say("Check failed", "Vérification échouée")}
                                  />
                                ))}
                              <span className="truncate font-medium text-ink">{sc.name}</span>
                              <span className="truncate text-ink-faint">{sc.triggerLabel}</span>
                            </div>
                            {ev && !ev.passed && ev.reasons[0] && (
                              <p className="mt-0.5 text-[10px] text-danger">{ev.reasons[0]}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            aria-label={say(
                              "Delete scenario {scName}",
                              "Supprimer le scénario {scName}",
                              { scName: sc.name },
                            )}
                            onClick={() => handleDeleteScenario(sc.id)}
                            className="cursor-pointer text-ink-faint hover:text-danger"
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
        )}
      </section>
    </div>
  );
}

function DockEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="flex h-full min-h-16 items-center justify-center px-4 text-center text-[11px] text-ink-muted">
      {children}
    </p>
  );
}

function ChipToggle({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "cursor-pointer rounded-xs border px-1.5 py-0.5 text-[10px] font-medium transition-colors",
        active
          ? "border-line-strong bg-surface-3 text-ink shadow-raise"
          : "border-line bg-surface-2 text-ink-muted hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function traceBadgeClass(outcome: string): string {
  if (outcome === "branch_then") return "bg-spark-soft text-spark-ink";
  if (outcome === "branch_else") return "bg-warning-soft text-warning";
  if (outcome === "subflow") return "bg-info-soft text-info";
  if (outcome === "error" || outcome === "stopped") return "bg-danger-soft text-danger";
  return "bg-surface-3 text-ink";
}
