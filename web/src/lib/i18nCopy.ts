import type { Plan } from "../api.ts";
import { PLAN_NAMES } from "../data/planGrid.ts";
import { message, type SourceCopy } from "../i18n/catalog.ts";
import type { TextRole } from "../blocks/translations.ts";
import type { ValueType } from "../blocks/valueTypes.ts";
import type { SearchKind } from "../search/searchDocuments.ts";
import type { ApiScope, Scope, WebhookDeliveryStatus, WebhookEvent } from "../types.ts";
import type { MissingTargetKind } from "../blocks/workspaceAnalysis.ts";

export interface AppCopy {
  nav: {
    bots: string;
    cloud: string;
    account: string;
    overview: string;
    blocks: string;
    activity: string;
    analytics: string;
    environments: string;
    servers: string;
    billing: string;
    settings: string;
    main: string;
    bot: string;
    switchBot: string;
    yourBots: string;
    allBots: string;
    addBot: string;
    docsAndHelp: string;
    signOut: string;
    languageGroup: string;
    betaLead: string;
    betaBadge: string;
    betaTail: string;
    yourBotsTitle: string;
    workspace: string;
    breadcrumb: string;
    themeGroup: string;
    themeNight: string;
    themeDay: string;
    expandSidebar: string;
    collapseSidebar: string;
    running: string;
  };
  common: {
    close: string;
  };
  status: {
    online: string;
    starting: string;
    stopped: string;
    error: string;
  };
  botsPage: {
    title: string;
    description: string;
    newBot: string;
    noBotTitle: string;
    noBotDescription: string;
    connectFirst: string;
    statusLabel: string;
    editBlocks: string;
    pendingTemplateTitle: (name: string) => string;
    pendingTemplateText: string;
    pendingTemplateDismiss: string;
    pendingImportTitle: Record<"embed" | "components" | "command", string>;
    pendingImportText: Record<"embed" | "components" | "command", string>;
  };
  connectBot: {
    title: string;
    tokenDescription: string;
    endpointDescription: string;
    stepToken: string;
    stepEndpoint: string;
    tokenStepOneLead: string;
    developerPortal: string;
    tokenStepOneTail: string;
    tokenStepTwoLead: string;
    tokenStepTwoMiddle: string;
    tokenStepTwoTail: string;
    tokenStepThree: string;
    tokenLabel: string;
    cancel: string;
    connect: string;
    connecting: string;
    couldNotAdd: string;
    waiting: string;
    verified: string;
    finish: string;
    pendingTag: string;
    pendingTitle: string;
    pendingBody: string;
    pendingAction: string;
  };
  accountPage: {
    title: string;
    description: string;
    exportTitle: string;
    exportDescription: string;
    downloadExport: string;
    deleteTitle: string;
    deleteDescription: string;
    deleteAccount: string;
    gdprWarning: string;
    confirmTitle: string;
    confirmDescription: string;
    typeToConfirmPrefix: string;
    typeToConfirmSuffix: string;
    cancel: string;
    deletePermanently: string;
    referralTitle: string;
    referralDescription: string;
    referralLinkLabel: string;
    copyReferral: string;
    copiedReferral: string;
    referralBonusHint: (reward: string, cap: string) => string;
    referralProgress: (rewarded: string, cap: string, earned: string) => string;
    referralInvitedBy: (username: string) => string;
    referralEmpty: string;
    referralUserCol: string;
    referralStatusCol: string;
    referralRewardCol: string;
    referralStatusLabels: Record<string, string>;
    promoTitle: string;
    promoDescription: string;
    promoPlaceholder: string;
    promoApply: string;
    promoSuccess: (amount: string, campaign: string) => string;
  };
  botHeader: {
    startBot: string;
    stopBot: string;
    addToServer: string;
  };
  overview: {
    statusText: {
      online: string;
      starting: string;
      stopped: string;
      error: string;
    };
  };
  activity: {
    totalRuns: string;
    succeeded: string;
    errorRate: string;
    avgDuration: string;
    dailyRuns: string;
    success: string;
    failed: string;
    topTriggers: string;
    clickToFilter: string;
    noWindowRuns: string;
    loading: string;
    p95Latency: string;
    all: string;
    allTriggers: string;
    searchPlaceholder: string;
    searchAria: string;
    clear: string;
    noMatch: string;
    noRunsYet: string;
  };
  billing: {
    currentPlan: string;
    active: string;
    freeDescription: string;
    paidDescription: string;
    planSetByTeam: string;
    cancelNotice: string;
    pastDue: string;
    billingPeriod: string;
    monthly: string;
    yearly: string;
    perMonth: string;
    perYear: string;
    twoMonthsFree: string;
    choosePlan: (plan: string) => string;
    changeInPortal: string;
    manageSub: string;
    plansTitle: string;
    plansDescription: string;
    usageTitle: string;
    runsUsed: (used: string, limit: string) => string;
    extraRuns: (extra: string) => string;
    serversTitle: string;
    servers: (count: string, limit: string) => string;
    serversUnlimited: (count: string) => string;
    serversUnknown: string;
    creditsHint: string;
    openCredits: string;
    creditCap: {
      title: string;
      description: string;
      spentWithoutCap: (spent: string) => string;
      spentOfCap: (spent: string, cap: string) => string;
      reached: string;
      label: string;
      placeholder: string;
      hint: (max: string, step: string) => string;
      save: string;
      remove: string;
      failed: string;
    };
    checkoutSuccess: string;
    checkoutCancelled: string;
    features: {
      runs: (count: string) => string;
      servers: (count: string) => string;
      unlimitedServers: string;
      variables: (count: string) => string;
      unlimitedVariables: string;
      history: (days: string) => string;
      versions: (count: string) => string;
      /** The space its images can take. */
      cloud: (space: string) => string;
      unlimitedVersions: string;
      interactionsOnly: string;
      gateway: string;
      presence: string;
      noWatermark: string;
      outgoingWebhook: string;
      outgoingWebhooks: (count: string) => string;
      prioritySupport: string;
    };
  };
  apiAccess: {
    title: string;
    description: string;
    panelDescription: string;
    open: string;
    scopes: Record<ApiScope, { label: string; hint: string }>;
    sensitive: string;
    permissions: string;
    bots: string;
    allBots: string;
    allBotsHint: string;
    chosenBots: string;
    chosenBotsHint: string;
    noBots: string;
    allBotsShort: string;
    deletedBots: string;
    assistantTitle: string;
    assistantDescription: string;
    assistantCommand: (assistant: string) => string;
    claudeCodeHint: string;
    codexHint: string;
    otherAssistants: string;
    otherAssistantsHint: string;
    browserAssistant: string;
    browserAssistantHint: string;
    serverAddress: string;
    appsTitle: string;
    appsDescription: string;
    appsEmpty: string;
    disconnect: string;
    disconnectTitle: (name: string) => string;
    disconnectDescription: string;
    tokensTitle: string;
    tokensDescription: string;
    tokensEmpty: string;
    newToken: string;
    newTokenDescription: string;
    tokenName: string;
    tokenNamePlaceholder: string;
    expiry: string;
    expiryDays: (days: string) => string;
    expiryNever: string;
    createToken: string;
    createdTitle: string;
    createdNotice: string;
    tokenValue: string;
    done: string;
    revoke: string;
    revokeTitle: (name: string) => string;
    revokeDescription: string;
    cancel: string;
    createdOn: (date: string) => string;
    expiresOn: (date: string) => string;
    expired: string;
    neverExpires: string;
    lastUsed: (date: string) => string;
    neverUsed: string;
    failed: string;
  };
  outgoingWebhooks: {
    title: string;
    description: string;
    add: string;
    empty: string;
    overLimit: string;
    seePlans: string;
    used: (count: string, allowed: string) => string;
    events: Record<WebhookEvent, { label: string; hint: string }>;
    testEvent: string;
    enabled: string;
    gaveUp: (date: string) => string;
    failing: (date: string) => string;
    test: string;
    edit: string;
    renew: string;
    delete: string;
    showDeliveries: string;
    hideDeliveries: string;
    deliveriesTitle: string;
    refresh: string;
    noDelivery: string;
    statuses: Record<WebhookDeliveryStatus, string>;
    answered: (status: number) => string;
    nextAttempt: (date: string) => string;
    replay: string;
    editTitle: string;
    formDescription: string;
    address: string;
    addressHint: string;
    eventsTitle: string;
    create: string;
    save: string;
    cancel: string;
    done: string;
    secretTitle: string;
    secretNotice: string;
    secret: string;
    renewTitle: string;
    renewDescription: string;
    deleteTitle: string;
    deleteDescription: (url: string) => string;
    failed: string;
  };
  authorize: {
    title: (name: string) => string;
    signedInAs: (username: string) => string;
    verified: (host: string) => string;
    unverified: string;
    returnsToSite: (address: string) => string;
    returnsToComputer: string;
    never: string;
    revocable: string;
    allow: string;
    deny: string;
    chooseOne: string;
    signInTitle: string;
    signInDescription: string;
    signIn: string;
    invalidTitle: string;
    returnToApp: string;
    backToDisblock: string;
    allowedTitle: string;
    deniedTitle: string;
    answered: string;
    failed: string;
  };
  accountBilling: {
    title: string;
    description: string;
    open: string;
    balanceTitle: string;
    balanceDescription: (runs: string, price: string) => string;
    topUp: (amount: string) => string;
    ledgerTitle: string;
    ledgerEmpty: string;
    ledgerTopUp: string;
    ledgerReferralReward: string;
    ledgerPromo: string;
    ledgerAdminAdjustment: string;
    ledgerExecutions: (runs: string, bot: string) => string;
    deletedBot: string;
    botsTitle: string;
    botsDescription: string;
    botsEmpty: string;
    botRuns: (used: string, limit: string) => string;
    creditsSuccess: string;
    creditsCancelled: string;
  };
  settings: {
    applicationId: string;
    copied: string;
    presenceTitle: string;
    presenceDescription: string;
    statusLabel: string;
    activityTypeLabel: string;
    activityTextLabel: string;
    activityPlaceholderNone: string;
    activityPlaceholderExample: string;
    presenceHint: string;
    presenceSaved: string;
    savePresence: string;
    statuses: {
      online: string;
      idle: string;
      dnd: string;
      invisible: string;
    };
    activities: {
      none: string;
      playing: string;
      listening: string;
      watching: string;
      competing: string;
      custom: string;
    };
    tokenTitle: string;
    tokenDescription: string;
    discordBotPage: string;
    tokenPlaceholder: string;
    showToken: string;
    hideToken: string;
    replaceToken: string;
    tokenReplaced: string;
    interactionsTitle: string;
    interactionsDescription: string;
    interactionsEndpointLabel: string;
    interactionsVerified: string;
    interactionsWaiting: string;
    copyEndpoint: string;
    interactionsStepOne: string;
    interactionsStepTwo: string;
    interactionsStepThree: string;
    secretsTitle: string;
    secretsDescription: string;
    secretNameLabel: string;
    secretNamePlaceholder: string;
    secretValueLabel: string;
    secretValuePlaceholder: string;
    saveSecret: string;
    deleteSecret: string;
    secretsHint: string;
    webhooksTitle: string;
    webhooksDescription: string;
    webhooksEmpty: string;
    webhookSecretConfigured: string;
    webhookSecretMissing: string;
    webhookSecretRequired: string;
    webhookSecretPlaceholder: string;
    webhookSaveSecret: string;
    webhookGenerateSecret: string;
    webhookDeleteSecret: string;
    webhookGeneratedNotice: string;
    webhookOrphanedBadge: string;
    openDeveloperPortal: string;
    serversTitle: string;
    serversDescription: string;
    includedPermissions: string;
    corePermissions: string;
    intentsTitle: string;
    intentsDescription: string;
    refreshStatus: string;
    membersIntent: string;
    membersIntentDesc: string;
    messageIntent: string;
    messageIntentDesc: string;
    openIntents: string;
    checking: string;
    enabledOnDiscord: string;
    requiredByTriggers: string;
    disabledNotUsed: string;
    removeTitle: string;
    removeDescription: string;
    remove: string;
    removeConfirmDesc: string;
    cancel: string;
    removeBot: string;
  };
  editor: {
    blockEditorTitle: string;
    history: string;
    templates: string;
    save: string;
    findBlock: string;
    jump: string;
    outline: string;
    embedBuilder: string;
    importExport: string;
    docs: string;
    valid: string;
    preview: string;
    simulate: string;
    json: string;
    block: string;
    hideRightPanel: string;
    undo: string;
    undoTitle: string;
    redo: string;
    redoTitle: string;
    findBlockTitle: string;
    helpers: string;
    helpersTitle: string;
    jumpTitle: string;
    outlineTitle: string;
    embedBuilderTitle: string;
    importExportTitle: string;
    docsTitle: string;
    /** The toolbar's issues badge and the list it opens. */
    issues: {
      count: (errors: number, warnings: number) => string;
      listLabel: string;
      focus: string;
      unattachedTag: string;
      unattachedMessage: string;
      loopTag: string;
      /** A "while" loop whose own blocks never change its condition. */
      endlessLoop: string;
      incompleteTag: string;
      typeTag: string;
      /** A value that does not fit its slot: `got` and `wanted` are value types. */
      wrongType: (got: ValueType, wanted: ValueType) => string;
      invalidJson: (reason: string) => string;
    };
    /** The translations of the commands: their dialog, and what is wrong with them. */
    translations: {
      button: string;
      buttonTitle: string;
      title: string;
      description: string;
      mainLabel: string;
      mainHint: string;
      chooseMain: string;
      setAside: (count: number, language: string) => string;
      languagesLabel: string;
      addLanguage: string;
      missing: (count: number) => string;
      complete: string;
      commandLabel: string;
      allCommands: string;
      onlyMissing: string;
      /** Names a translation's input: what the text is, and its original. */
      inputLabel: (role: string, original: string, language: string) => string;
      roles: Record<TextRole, string>;
      menus: Record<"user_menu" | "message_menu", string>;
      preview: (language: string) => string;
      noCommands: string;
      noMain: string;
      noLanguage: string;
      allTranslated: (language: string) => string;
      removeLanguage: (language: string) => string;
      confirmRemoval: (language: string, count: number) => string;
      remove: string;
      keep: string;
      tag: string;
      issue: (original: string, language: string, problem: string) => string;
      problems: {
        empty: string;
        tooLong: (length: number, max: number) => string;
        characters: string;
        clash: string;
        unknownLocale: string;
        conflict: (first: string, second: string) => string;
      };
    };
    /** Variables in texts: what is wrong with them, and the help to write them. */
    variables: {
      tag: string;
      problems: {
        /** `suggestion` is `none` when no variable is close to `token`. */
        unknown: (token: string, suggestion: string) => string;
        unavailable: (token: string) => string;
        needsBlock: (token: string, block: string) => string;
        unknownOption: (token: string, name: string) => string;
        unknownField: (token: string, name: string) => string;
        setLater: (token: string, name: string) => string;
        neverSet: (token: string, name: string) => string;
        tooEarly: (token: string) => string;
        fixedField: (token: string) => string;
        secret: (token: string) => string;
      };
      types: Record<ValueType, string>;
      /** Next to a variable only some paths or events fill. */
      sometimes: string;
      sometimesTitle: string;
      insert: string;
      insertHint: string;
      search: string;
      noMatch: (query: string) => string;
      none: string;
      example: (value: string) => string;
      keys: string;
      textLabel: string;
      format: {
        label: string;
        bold: string;
        italic: string;
        underline: string;
        strike: string;
        spoiler: string;
        code: string;
        codeBlock: string;
        quote: string;
        list: string;
        link: string;
      };
      done: string;
      /** The list of all variables, opened from the toolbar. */
      list: {
        button: string;
        buttonTitle: string;
        title: string;
        description: string;
        all: string;
        copy: string;
        copied: string;
        copyToken: (token: string) => string;
      };
      picker: {
        search: Record<"channel" | "role" | "member", string>;
        fromBot: string;
        noServer: string;
        /** The servers have none the bot can see. */
        empty: Record<"channel" | "role" | "member", string>;
        noMatch: (query: string) => string;
        more: (count: number) => string;
      };
    };
    /** What opens below a colour, an emoji or a list on a block. */
    fields: {
      colour: { label: string; presets: string; custom: string; clear: string };
      emoji: { label: string; custom: string; noMatch: (query: string) => string };
      choices: {
        title: Record<"channelTypes" | "fileTypes", string>;
        hint: Record<"channelTypes" | "fileTypes", string>;
        custom: string;
        add: string;
        remove: (value: string) => string;
        invalid: string;
        full: (max: number) => string;
      };
    };
    /** Save state, sync and the errors shown next to the Save button. */
    status: {
      /** Saved and deployed to production. */
      savedLive: string;
      /** Saved and deployed to the test environment, production unchanged. */
      savedTest: string;
      /** Link to the Environments page, where test is promoted to production. */
      promote: string;
      checkingIntents: string;
      saving: string;
      saveFailed: string;
      intentsCheckFailed: string;
      previewFailed: string;
      servers: (count: number) => string;
      syncDiscord: string;
      syncTitle: string;
      costTitle: string;
    };
    /** The banner listing privileged intents the triggers need and the bot lacks. */
    missingIntents: {
      title: (count: number) => string;
      open: string;
      recheck: string;
      /** Labels joined with this word: "A and B". */
      and: string;
      enableBefore: (labels: string) => string;
      enableAfter: string;
    };
    /** The draft, saved while editing in this browser and in the account. */
    draft: {
      /** The banner offering a copy that diverged from the blocks on screen. */
      title: string;
      body: string;
      discard: string;
      restore: string;
      status: {
        /** New blocks nobody edited yet, such as the starter command. */
        notLive: string;
        notLiveTitle: string;
        saving: string;
        saved: string;
        local: string;
        localTitle: string;
      };
    };
    /** The banner over a version saved without blocks, which were made from its program. */
    assistantChange: {
      title: string;
      description: (changed: string) => string;
      undo: string;
      dismiss: string;
    };
    openedVersion: {
      title: (version: number) => string;
      online: string;
      notOnline: string;
      incomplete: (parts: string) => string;
      failure: (reason: string) => string;
      dismiss: string;
    };
    /** The banner over blocks a later version was saved without. */
    conflict: {
      title: (version: number) => string;
      body: string;
      open: (version: number) => string;
      replace: string;
    };
    panes: {
      label: string;
      blocks: string;
      inspector: string;
    };
    /** The floating toolbar over the canvas. */
    canvas: {
      label: string;
      zoomOut: string;
      zoomIn: string;
      resetZoom: string;
      fit: string;
      fitTitle: string;
      cleanUp: string;
      cleanUpTitle: string;
      expandAll: string;
      collapseAll: string;
      expandAllTitle: string;
      collapseAllTitle: string;
      enableSnap: string;
      disableSnap: string;
      snapOnTitle: string;
      snapOffTitle: string;
      shortcuts: string;
      shortcutsTitle: string;
      inspector: string;
      inspectorTitle: string;
    };
    /** Moving a chain of blocks into a new subflow. */
    extractSubflow: {
      title: string;
      description: string;
      nameLabel: string;
      normalizedId: string;
      cancel: string;
      submit: string;
    };
    /** The workspace outline dialog. */
    outlineDialog: {
      title: string;
      description: string;
      tabsLabel: string;
      handlersTab: (count: number) => string;
      variablesTab: (count: number) => string;
      orphansTab: (count: number) => string;
      triggers: (count: number) => string;
      noTriggers: string;
      disabled: string;
      collapsed: string;
      topLevelSteps: (count: number) => string;
      focus: string;
      subflows: (count: number) => string;
      noSubflows: string;
      subflowStats: (steps: number, callers: number) => string;
      noVariables: string;
      variableStats: (writes: number, reads: number) => string;
      notReached: string;
      usedBy: (triggers: string) => string;
      noOrphans: string;
      source: string;
      orphanLabel: Record<MissingTargetKind, string>;
      orphanCreate: Record<MissingTargetKind, string>;
    };
    /** The right pane: Discord preview, compiled JSON and the selected block. */
    inspector: {
      label: string;
      tabsLabel: string;
      formatLabel: string;
      sampleMessages: (count: number) => string;
      programSummary: (handlers: number, subflows: number) => string;
      noProgram: string;
      copied: string;
      copyJson: string;
      nothingCompiled: string;
      nothingCompiledBody: string;
      loadingSimulator: string;
      active: string;
      disabled: string;
      defaultDescription: string;
      testTrigger: string;
      duplicate: string;
      enable: string;
      disable: string;
      capability: string;
      resource: string;
      event: string;
      endpoint: string;
      intents: string;
      permissions: string;
      data: string;
      limits: string;
      privileged: string;
      noBlock: string;
      noBlockBody: string;
    };
    /** The chrome around the Discord message preview. */
    discordPreview: {
      label: string;
      title: string;
      subtitle: string;
      messages: (count: number) => string;
      when: (trigger: string) => string;
      onlyYou: string;
      locate: string;
      locateTitle: string;
      incomplete: string;
      empty: string;
      staticFooter: string;
      previewOnlyFooter: string;
    };
    /** Checks over the workspace's dependency graph, listed with the validation issues. */
    insights: {
      subflowTag: string;
      variableTag: string;
      unreachableSubflow: (name: string) => string;
      calledOnlyByUnreachable: (name: string) => string;
      /** A variable of each scope, as the subject of a sentence. */
      variable: Record<Scope, string>;
      neverRead: (variable: string, name: string) => string;
      neverWritten: (variable: string, name: string) => string;
    };
    /** Renaming a variable everywhere, from the outline or a variable block's menu. */
    rename: {
      action: string;
      menuItem: string;
      fieldLabel: (name: string) => string;
      submit: string;
      cancel: string;
      invalid: string;
      unchanged: string;
      taken: (name: string) => string;
      done: (from: string, to: string, blocks: number, placeholders: number) => string;
    };
    /** The Cmd+K search: blocks, snippets, templates, placeholders and help articles. */
    search: {
      title: string;
      description: string;
      shortcut: string;
      modeAll: string;
      modeWorkspace: (count: number) => string;
      modeSnippets: (count: number) => string;
      results: (count: number) => string;
      inputLabelAll: string;
      inputLabelSnippets: string;
      inputLabelWorkspace: string;
      placeholderAll: string;
      placeholderSnippets: string;
      placeholderWorkspace: string;
      categoryFilter: string;
      allCategories: string;
      listAll: string;
      listSnippets: string;
      listWorkspace: string;
      emptyAll: string;
      emptySnippets: string;
      emptyWorkspace: string;
      groups: Record<SearchKind, string>;
      insert: string;
      insertSnippet: string;
      jump: string;
      openTemplate: string;
      copy: string;
      copied: (token: string) => string;
      copyFailed: string;
      openDoc: string;
      disabled: string;
      meaning: string;
      tip: string;
      navigate: string;
      select: string;
      close: string;
    };
  };
  /** The block reference dialog's help tab and docs links. */
  blockHelp: {
    docsLink: (label: string) => string;
    referenceTitle: string;
    referenceText: string;
    troubleshootingTitle: string;
    troubleshootingText: string;
    helpCenterTitle: string;
    helpCenterText: string;
  };
  plans: {
    names: Record<Plan, string>;
    paidBadge: string;
    paidBlockHint: string;
    inspectorTitle: string;
    inspectorPaid: string;
    inspectorEveryPlan: string;
    inspectorLocked: (plan: string) => string;
    upgradeBot: string;
    /** The inspector's link to the selected block's page in the block reference. */
    blockDocs: string;
    graceNotice: (date: string) => string;
    serverLimitNotice: (servers: number, limit: number) => string;
    presenceLocked: string;
    watermarkNote: string;
    removeWatermark: string;
  };
  templates: {
    title: string;
    description: string;
    listLabel: string;
    freeBadge: string;
    needsIntents: (intents: string) => string;
    intentsDisabled: (intents: string) => string;
    intentsRequired: (intents: string) => string;
    paidTitle: string;
    paidBody: string;
    useFreeVersion: (name: string) => string;
    quickSetup: string;
    quickSetupHint: string;
    pick: (label: string) => string;
    chooseChannel: string;
    chooseRole: string;
    replaceWarning: string;
    confirmReplace: string;
    cancel: string;
    replaceCurrent: string;
    addToWorkspace: string;
    addBelowStarter: string;
    useTemplate: string;
  };
  waitlist: {
    title: string;
    body: (position: string) => string;
  };
  environments: {
    loadFailed: string;
    loadEnvironmentFailed: string;
    deployFailed: string;
    rollbackFailed: string;
    promoteFailed: string;
    configureFailed: string;
    name: (slug: string) => string;
    application: (applicationId: string) => string;
    liveVersion: string;
    notDeployed: string;
    version: (version: number) => string;
    prunedVersion: string;
    deployVersion: (version: number) => string;
    noSavedVersion: string;
    promote: string;
    commandsEmpty: string;
    globalScope: string;
    serverScope: (guildId: string) => string;
    commandKind: (kind: string) => string;
    installationTitle: string;
    installationIntro: string;
    installationLoading: string;
    loadInstallationFailed: string;
    installationFailed: string;
    guildInstallLabel: string;
    guildInstallHint: string;
    userInstallLabel: string;
    userInstallHint: string;
    installationInUse: string;
    guildInstallMissing: string;
    userInstallMissing: string;
    targetsTitle: string;
    targetsIntro: string;
    targetsEmpty: string;
    targetsLoading: string;
    targetModeLabel: (name: string) => string;
    targetGlobal: string;
    targetServers: string;
    notTargetable: string;
    serversUnavailable: string;
    serverIdLabel: (name: string) => string;
    serverIdPlaceholder: string;
    addServer: string;
    removeServer: (name: string) => string;
    invalidServerId: string;
    noServerSelected: (names: string) => string;
    targetsLimit: (count: number, max: number) => string;
    saveTargets: string;
    targetsSaved: string;
    targetsFailed: string;
    historyTitle: string;
    historyEmpty: string;
    outcome: (outcome: string) => string;
    setupNotice: string;
    tokenLabel: string;
    tokenPlaceholder: string;
    configure: string;
    pickerLabel: string;
    testDataNotice: string;
  };
  botPages: {
    copy: string;
    copied: string;
    refresh: string;
    overview: {
      openEditor: string;
      programTitle: string;
      programDescription: string;
      testInSimulator: string;
      emptyTitle: string;
      emptyBody: string;
      startFromTemplate: string;
      triggerGroups: {
        commands: string;
        interactions: string;
        messages: string;
        members: string;
        server: string;
        schedules: string;
      };
      subflows: string;
      openInSimulator: (trigger: string) => string;
      recentTitle: string;
      viewAllActivity: string;
      healthyRuns: (runs: number) => string;
      failedRuns: (failed: number, runs: number) => string;
      checklistTitle: string;
      checklistProgress: (done: number, total: number) => string;
      checkTrigger: string;
      checkTriggerAction: string;
      checkEndpoint: string;
      checkEndpointAction: string;
      checkIntents: string;
      checkIntentsAction: string;
      checkServer: string;
      checkServerAction: string;
      checkRunning: string;
      checkRunningAction: string;
      usageTitle: string;
      runsThisMonth: string;
      servers: string;
      plan: string;
      changePlan: string;
      detailsTitle: string;
      applicationId: string;
      addedOn: string;
    };
    activity: {
      title: string;
      description: string;
      windowLabel: string;
      windowDays: (days: number) => string;
      logTitle: string;
      logDescription: (count: number) => string;
      statusFilter: string;
      triggerFilter: string;
      dailyChart: (days: number) => string;
      dayTooltip: (day: string, runs: number, failed: number) => string;
      peak: (runs: number) => string;
    };
    deployments: {
      title: string;
      description: string;
      updated: (date: string) => string;
      upToDate: string;
      rollBackTo: (version: number) => string;
      promoteHint: string;
      testTitle: string;
      testBody: string;
      removeTest: string;
      removeTestDescription: string;
      removeTestSaves: string;
      removeTestFailed: string;
      detailsTitle: string;
      registeredTitle: string;
      registeredDescription: string;
      historyDescription: string;
    };
    analytics: {
      title: string;
      description: string;
      tabsLabel: string;
      logs: string;
      traces: string;
      monitoring: string;
      lastDay: string;
      rangeKept: (days: string) => string;
      loadFailed: string;
      compared: string;
      median: string;
      runsChart: string;
      durationChart: string;
      showTable: string;
      time: string;
      errorsTitle: string;
      errorsEmpty: string;
      lastSeen: (date: string) => string;
      actionsTitle: string;
      actionsDescription: string;
      actionsEmpty: string;
      countersTitle: string;
      countersDescription: string;
      logsDescription: string;
      logsEmpty: string;
      logsSearch: string;
      tracesDescription: string;
      sortLabel: string;
      newest: string;
      slowest: string;
      noTrace: string;
      loadMore: string;
      status: string;
      lastRun: string;
      lastFailure: string;
      never: string;
      lastHour: string;
      runsAndFailed: (runs: string, failed: string) => string;
      connections: string;
      lastEvent: string;
      pendingTasks: string;
      historyKept: string;
    };
    servers: {
      title: string;
      description: string;
      members: string;
      online: string;
      administrator: string;
      search: string;
      sortLabel: string;
      sortName: string;
      partial: string;
      loadMore: string;
      loadFailed: string;
      empty: string;
      noMatch: string;
      owner: string;
      joined: string;
      created: string;
      language: string;
      channels: string;
      roles: string;
      boosts: string;
      boostsValue: (count: string, level: number) => string;
      serverId: string;
      copyId: string;
      openInDiscord: string;
      runs: string;
      nickname: string;
      botRoles: string;
      noRoles: string;
      permissions: string;
      missing: (permissions: string) => string;
      activityTitle: (days: number) => string;
      lastRun: string;
      noRuns: string;
    };
    settings: {
      title: string;
      description: string;
      tabsLabel: string;
      tabs: {
        general: string;
        discord: string;
        integrations: string;
        webhooks: string;
      };
      identityTitle: string;
      identityDescription: string;
      developerPortal: string;
      dangerTitle: string;
      environmentHint: string;
    };
    billing: {
      title: string;
      description: string;
    };
  };
  tokenRejected: {
    status: string;
    title: string;
    body: string;
    action: string;
    test: string;
    checklist: string;
  };
  suspension: {
    title: string;
    rateLimit: string;
    admin: string;
    note: (note: string) => string;
    resume: string;
    tag: string;
  };
}

export const APP_COPY: SourceCopy<AppCopy> = {
  en: {
    nav: {
      bots: "Bots",
      cloud: "Cloud",
      account: "Account",
      overview: "Overview",
      blocks: "Editor",
      activity: "Activity",
      analytics: "Analytics",
      environments: "Deployments",
      servers: "Servers",
      billing: "Plan & usage",
      settings: "Settings",
      main: "Main",
      bot: "Bot",
      switchBot: "Switch bot",
      yourBots: "Your bots",
      allBots: "All bots",
      addBot: "Add a bot",
      docsAndHelp: "Docs & Help",
      signOut: "Sign out",
      languageGroup: "Interface language",
      betaLead: "Disblock is in ",
      betaBadge: "beta",
      betaTail: ". Hosting is free while we build, and a lot is coming.",
      yourBotsTitle: "Your bots — Disblock",
      workspace: "Workspace",
      breadcrumb: "Breadcrumb",
      themeGroup: "Theme",
      themeNight: "Night",
      themeDay: "Day",
      expandSidebar: "Expand sidebar",
      collapseSidebar: "Collapse sidebar",
      running: "Running",
    },
    common: {
      close: "Close",
    },
    status: {
      online: "Online",
      starting: "Starting",
      stopped: "Stopped",
      error: "Error",
    },
    botsPage: {
      title: "Your bots",
      description: "Manage your Discord bots and their status.",
      newBot: "New bot",
      noBotTitle: "No bot yet",
      noBotDescription: "Connect a Discord bot to start building it with blocks.",
      connectFirst: "Connect your first bot",
      statusLabel: "Status",
      editBlocks: "Edit blocks",
      pendingTemplateTitle: message.en("Add the {name} template", "name"),
      pendingTemplateText:
        "Click Edit blocks on the bot that should get it: the template opens in its editor.",
      pendingTemplateDismiss: "Not now",
      pendingImportTitle: {
        embed: "Add the message from the embed builder",
        components: "Add the components from the components builder",
        command: "Add the slash command from the command builder",
      },
      pendingImportText: {
        embed:
          "Click Edit blocks on the bot that should send it: the message is added to its editor as a block.",
        components:
          "Click Edit blocks on the bot that should send them: the message is added to its editor as a block.",
        command:
          "Click Edit blocks on the bot that should run it: the command trigger is added to its editor.",
      },
    },
    connectBot: {
      title: "Connect a bot",
      tokenDescription: "Disblock hosts the bot and manages its slash commands from now on.",
      endpointDescription:
        "Required: Discord delivers slash commands, buttons, menus, and modals only to this URL.",
      stepToken: "Bot token",
      stepEndpoint: "Interactions Endpoint URL",
      tokenStepOneLead: "Open the",
      developerPortal: "Discord Developer Portal",
      tokenStepOneTail: "and create an application, or pick one.",
      tokenStepTwoLead: "In",
      tokenStepTwoMiddle: ", click",
      tokenStepTwoTail: "and copy it.",
      tokenStepThree: "Paste the token below.",
      tokenLabel: "Bot token",
      cancel: "Cancel",
      connect: "Connect",
      connecting: "Connecting…",
      couldNotAdd: "Could not add the bot",
      waiting: "Waiting for Discord to verify the URL…",
      verified: "Discord verified the URL. The bot is ready.",
      finish: "Open the bot",
      pendingTag: "Setup required",
      pendingTitle: "Add the Interactions Endpoint URL",
      pendingBody:
        "Discord does not deliver this bot's slash commands, buttons, menus, or modals until the URL is set in the Developer Portal.",
      pendingAction: "Set it up",
    },
    accountPage: {
      title: "Account & data",
      description: "Download your account data or permanently remove your Disblock account.",
      exportTitle: "Export your data",
      exportDescription:
        "Download a machine-readable JSON copy of your account, bot configuration, execution history, and saved variables. Bot tokens are never included. It also links to your Cloud images for 7 days.",
      downloadExport: "Download export",
      deleteTitle: "Delete account",
      deleteDescription:
        "This permanently removes your Disblock account and all hosted bots, programs, logs, and variables. Active Stripe subscriptions are cancelled before deletion. Your Cloud images are deleted too.",
      deleteAccount: "Delete account",
      gdprWarning:
        "Download an export first. Payment records held by Stripe can remain subject to its legal retention duties.",
      confirmTitle: "Permanently delete your account?",
      confirmDescription:
        "This cannot be undone. Your bots will stop and their Discord slash commands will be removed.",
      typeToConfirmPrefix: "Type",
      typeToConfirmSuffix: "to confirm",
      cancel: "Cancel",
      deletePermanently: "Delete permanently",
      referralTitle: "Referrals",
      referralDescription:
        "Share your personal link. Each eligible friend gets a first-month discount, and you receive prepaid credits after they first subscribe to Pro, Ultra or Max.",
      referralLinkLabel: "Your referral link",
      copyReferral: "Copy link",
      copiedReferral: "Copied",
      referralBonusHint: message.en(
        "{reward} credit reward per converted referral · up to {cap} rewards per UTC year.",
        "reward",
        "cap",
      ),
      referralProgress: message.en(
        "{rewarded} / {cap} rewarded this year · {earned} earned overall",
        "rewarded",
        "cap",
        "earned",
      ),
      referralInvitedBy: message.en("Referred by {username}", "username"),
      referralEmpty: "No referrals recorded yet.",
      referralUserCol: "Account",
      referralStatusCol: "Status",
      referralRewardCol: "Reward",
      referralStatusLabels: {
        pending: "Pending payment",
        rewarded: "Rewarded",
        rejected: "Rejected",
        capped: "Annual cap reached",
      },
      promoTitle: "Promo code",
      promoDescription: "Redeem a campaign code to add bonus credits to your account.",
      promoPlaceholder: "LAUNCH2026",
      promoApply: "Redeem",
      promoSuccess: message.en("{amount} added from {campaign}.", "amount", "campaign"),
    },
    botHeader: {
      startBot: "Start the bot",
      stopBot: "Stop the bot",
      addToServer: "Add to a server",
    },
    overview: {
      statusText: {
        online: "Connected to Discord",
        starting: "Connecting to Discord…",
        stopped: "Stopped, it does not answer",
        error: "Stopped because of an error",
      },
    },
    activity: {
      totalRuns: "Total runs",
      succeeded: "Succeeded",
      errorRate: "Error rate",
      avgDuration: "Avg duration",
      dailyRuns: "Daily runs",
      success: "Success",
      failed: "Failed",
      topTriggers: "Top triggers",
      clickToFilter: "Click to filter log",
      noWindowRuns: "No executions recorded in this window.",
      loading: "Loading…",
      p95Latency: "P95 latency",
      all: "All",
      allTriggers: "All triggers",
      searchPlaceholder: "Search trigger or error…",
      searchAria: "Search executions",
      clear: "Clear",
      noMatch: "No runs match the current filters.",
      noRunsYet: "Nothing ran yet. Use one of your bot's triggers in Discord and it shows up here.",
    },
    billing: {
      currentPlan: "Current plan",
      active: "Active",
      freeDescription:
        "Free answers slash commands, buttons, menus and modals. Upgrade this bot for gateway events, scheduled tasks, a custom status and higher limits.",
      paidDescription: "Change or cancel its plan in the billing portal.",
      planSetByTeam: "The Disblock team set this bot's plan, so it can't be changed here.",
      cancelNotice:
        "This plan is set to cancel at the end of the current billing period. You can resume it in the billing portal.",
      pastDue: "A payment is required: until it goes through, this bot runs on Free.",
      billingPeriod: "Billing period",
      monthly: "Monthly",
      yearly: "Yearly",
      perMonth: "per month",
      perYear: "per year",
      twoMonthsFree: "2 months free",
      choosePlan: message.en("Choose {plan}", "plan"),
      changeInPortal: "Change in billing portal",
      manageSub: "Manage subscription",
      plansTitle: "Plans",
      plansDescription:
        "Each bot has its own plan. Prices include tax; Stripe shows the renewal terms before you pay.",
      usageTitle: "This month",
      runsUsed: message.en("{used} of {limit} DCU", "used", "limit"),
      extraRuns: message.en("including {extra} bought with credits", "extra"),
      serversTitle: "Servers",
      servers: message.en("{count} of {limit} servers", "count", "limit"),
      serversUnlimited: message.en("{count} servers", "count"),
      serversUnknown: "Server count not checked yet",
      creditsHint:
        "A run costs 1 DCU, plus 1 or 2 for each large image it draws. Past its monthly DCU, a bot spends your account's credits, 1,000 DCU at a time. Without credits, or once it spent its cap, it pauses until next month.",
      openCredits: "Credits and usage",
      creditCap: {
        title: "Monthly credit cap",
        description:
          "The most credits this bot may spend in a month. At the cap, it stops until next month, even if your account has credits left.",
        spentWithoutCap: (spent) => `${spent} in credits spent this month, no cap`,
        spentOfCap: (spent, cap) => `${spent} of ${cap} in credits spent this month`,
        reached:
          "This bot is stopped: it used its DCU, and buying more would pass its cap. Raise the cap to start it again now, or wait for next month.",
        label: "Cap in euros",
        placeholder: "No cap",
        hint: (max, step) =>
          `Up to ${max}, in steps of ${step}. At 0, the bot never spends credits.`,
        save: "Save cap",
        remove: "Remove cap",
        failed: "Could not save the cap",
      },
      checkoutSuccess:
        "Payment received. The new plan applies as soon as Stripe confirms it, usually within a few seconds.",
      checkoutCancelled: "Checkout cancelled: nothing was charged.",
      features: {
        runs: message.en("{count} DCU a month", "count"),
        servers: message.en("Up to {count} servers", "count"),
        unlimitedServers: "Unlimited servers",
        variables: message.en("{count} saved variables", "count"),
        unlimitedVariables: "Unlimited saved variables",
        history: message.en("{days} days of execution history", "days"),
        versions: message.en("Last {count} program versions", "count"),
        cloud: message.en("{space} of images in your Cloud", "space"),
        unlimitedVersions: "Every program version",
        interactionsOnly: "Interactions: commands, buttons, menus, modals",
        gateway: "Gateway events and scheduled tasks",
        presence: "Custom status and activity",
        noWatermark: "No “Made with Disblock” footer",
        outgoingWebhook: "1 outgoing webhook",
        outgoingWebhooks: (count) => `${count} outgoing webhooks`,
        prioritySupport: "Priority support",
      },
    },
    apiAccess: {
      title: "API and applications",
      description:
        "What can act on your bots besides you: the applications you connected and your own tokens.",
      panelDescription: "Connected applications and personal tokens for the Disblock API.",
      open: "Manage access",
      scopes: {
        "bots:read": {
          label: "Read your bots",
          hint: "Their name, programs, versions and settings.",
        },
        "logs:read": {
          label: "Read activity",
          hint: "Execution history, errors and usage.",
        },
        "programs:write": {
          label: "Edit programs",
          hint: "Save new versions, without putting them online.",
        },
        "webhooks:manage": {
          label: "Manage webhooks",
          hint: "Create, change and delete webhooks.",
        },
        "deploy:test": {
          label: "Deploy to test",
          hint: "Put a version online in the test environment.",
        },
        "deploy:production": {
          label: "Deploy to production",
          hint: "Change what your live bots do for their members.",
        },
      },
      sensitive: "Sensitive",
      permissions: "Permissions",
      bots: "Bots",
      allBots: "All your bots",
      allBotsHint: "Including those you add later.",
      chosenBots: "Only some bots",
      chosenBotsHint: "Tick the bots to share.",
      noBots: "You have no bot yet.",
      allBotsShort: "All bots",
      deletedBots: "Deleted bots",
      assistantTitle: "Connect an assistant",
      assistantDescription:
        "Let your AI assistant find why a run failed, save a change as a new version and try it in test. It deploys to production only if you tick that permission.",
      assistantCommand: (assistant) => `Command for ${assistant}`,
      claudeCodeHint:
        "Run this in a terminal, then type /mcp in Claude Code to sign in. It also installs skills to fix and change bots.",
      codexHint:
        "Run this in a terminal: your browser opens to sign in. It also installs the skills.",
      otherAssistants: "ChatGPT and others",
      otherAssistantsHint: "Add this address as an MCP server or a connector in the assistant.",
      browserAssistant: "Your browser's assistant",
      browserAssistantHint:
        "Nothing to install: open a bot's blocks and ask the assistant. It changes the blocks in front of you, and only you can save. The browser must support WebMCP, which Chrome is still testing.",
      serverAddress: "MCP server address",
      appsTitle: "Connected applications",
      appsDescription: "Applications you allowed to use the Disblock API in your name.",
      appsEmpty: "No application is connected.",
      disconnect: "Disconnect",
      disconnectTitle: (name) => `Disconnect ${name}?`,
      disconnectDescription:
        "It loses its access at once. You can connect it again from the application.",
      tokensTitle: "Personal tokens",
      tokensDescription:
        "For your scripts and continuous integration. A token works like a password: keep it secret.",
      tokensEmpty: "No token yet.",
      newToken: "New token",
      newTokenDescription: "Give it only what it needs.",
      tokenName: "Name",
      tokenNamePlaceholder: "Deploys from GitHub",
      expiry: "Expiration",
      expiryDays: (days) => `${days} days`,
      expiryNever: "Never",
      createToken: "Create token",
      createdTitle: "Your new token",
      createdNotice: "Copy it now: it will not be shown again.",
      tokenValue: "Token",
      done: "Done",
      revoke: "Revoke",
      revokeTitle: (name) => `Revoke ${name}?`,
      revokeDescription: "Whatever uses this token stops working at once. This cannot be undone.",
      cancel: "Cancel",
      createdOn: (date) => `Created ${date}`,
      expiresOn: (date) => `Expires ${date}`,
      expired: "Expired",
      neverExpires: "Does not expire",
      lastUsed: (date) => `Last used ${date}`,
      neverUsed: "Never used",
      failed: "Something went wrong, please try again.",
    },
    outgoingWebhooks: {
      title: "Outgoing webhooks",
      description:
        "Addresses Disblock calls when something happens to this bot, in test and in production. Each request is signed, and sent again when the address does not answer.",
      add: "New webhook",
      empty: "No webhook yet. Add one to hear about deployments, errors or a refused token.",
      overLimit:
        "This webhook receives nothing: the bot's plan has fewer. Turn another one off, or upgrade the bot.",
      seePlans: "See the plans",
      used: (count, allowed) => `${count} of ${allowed} used`,
      events: {
        "deployment.succeeded": {
          label: "Deployment succeeded",
          hint: "A version went online in an environment.",
        },
        "deployment.failed": {
          label: "Deployment failed",
          hint: "A version could not go online, and why.",
        },
        "runs.failed": {
          label: "Errors",
          hint: "The runs that failed, gathered into one message every 5 minutes at most.",
        },
        "token.rejected": {
          label: "Token refused",
          hint: "Discord no longer accepts the bot's token.",
        },
        "quota.reached": {
          label: "DCU limit reached",
          hint: "The bot used all its DCU this month, and its credits.",
        },
        "bot.suspended": {
          label: "Bot suspended",
          hint: "Disblock stopped the bot, and why.",
        },
      },
      testEvent: "Test",
      enabled: "Send events",
      gaveUp: (date) =>
        `Disblock turned this webhook off on ${date}: its address kept failing. Fix it, then turn the webhook on again.`,
      failing: (date) => `Nothing got through since ${date}. Disblock keeps trying.`,
      test: "Send a test",
      edit: "Edit",
      renew: "New secret",
      delete: "Delete",
      showDeliveries: "Show deliveries",
      hideDeliveries: "Hide deliveries",
      deliveriesTitle: "Latest deliveries, kept for 30 days",
      refresh: "Refresh",
      noDelivery: "Nothing was sent yet.",
      statuses: { pending: "Waiting", delivered: "Delivered", failed: "Failed" },
      answered: (status) => `Answered ${status}`,
      nextAttempt: (date) => `next attempt on ${date}`,
      replay: "Send again",
      editTitle: "Edit the webhook",
      formDescription: "Your server receives a JSON POST request for each event you choose.",
      address: "Address",
      addressHint: "It starts with https:// and can be reached from the Internet.",
      eventsTitle: "Events",
      create: "Create webhook",
      save: "Save",
      cancel: "Cancel",
      done: "Done",
      secretTitle: "Signing secret",
      secretNotice:
        "Copy this secret now: it is not shown again. Your server uses it to check that a request comes from Disblock.",
      secret: "Secret",
      renewTitle: "Make a new signing secret?",
      renewDescription:
        "The current secret stops at once: until your server has the new one, it will refuse the requests.",
      deleteTitle: "Delete this webhook?",
      deleteDescription: (url) => `${url} will not be called again, and its deliveries are erased.`,
      failed: "Something went wrong, try again.",
    },
    authorize: {
      title: (name) => `Allow ${name} to use your Disblock account?`,
      signedInAs: (username) => `Signed in as ${username}`,
      verified: (host) => `Published by ${host}`,
      unverified:
        "This application chose its own name and Disblock did not check it. Continue only if you just started this from an application you trust.",
      returnsToSite: (address) => `You will return to ${address}`,
      returnsToComputer: "You will return to a program on this computer",
      never: "It never sees your bots' Discord tokens or secrets, nor your billing.",
      revocable: "You can disconnect it at any time from your account.",
      allow: "Allow",
      deny: "Deny",
      chooseOne: "Choose at least one permission and one bot.",
      signInTitle: "Sign in to continue",
      signInDescription:
        "An application asks for access to your Disblock account. Sign in to see what it asks for.",
      signIn: "Sign in with Discord",
      invalidTitle: "This request cannot be approved",
      returnToApp: "Return to the application",
      backToDisblock: "Go to Disblock",
      allowedTitle: "Access allowed",
      deniedTitle: "Access denied",
      answered: "Return to the application. You can close this page.",
      failed: "Disblock is unreachable, please try again.",
    },
    accountBilling: {
      title: "Credits and usage",
      description:
        "Prepaid credits shared by all your bots, and each bot's plan and DCU this month.",
      open: "Credits and usage",
      balanceTitle: "Credits",
      balanceDescription: message.en(
        "Spent only when a bot passes its monthly DCU: {runs} DCU for {price}. Never billed after the fact.",
        "runs",
        "price",
      ),
      topUp: message.en("Add {amount}", "amount"),
      ledgerTitle: "History",
      ledgerEmpty: "No credits bought or spent yet.",
      ledgerTopUp: "Top-up",
      ledgerReferralReward: "Referral reward",
      ledgerPromo: "Promo code",
      ledgerAdminAdjustment: "Credit adjustment",
      ledgerExecutions: message.en("{runs} DCU for {bot}", "runs", "bot"),
      deletedBot: "a deleted bot",
      botsTitle: "Bots this month",
      botsDescription: "DCU used against each bot's plan, credits included.",
      botsEmpty: "No bots yet.",
      botRuns: message.en("{used} / {limit}", "used", "limit"),
      creditsSuccess:
        "Payment received. The credits appear as soon as Stripe confirms the payment.",
      creditsCancelled: "Top-up cancelled: nothing was charged.",
    },
    settings: {
      applicationId: "Application ID:",
      copied: "Copied",
      presenceTitle: "Bot presence",
      presenceDescription:
        "Set the online status and Discord activity shown on your bot's profile.",
      statusLabel: "Status",
      activityTypeLabel: "Activity type",
      activityTextLabel: "Activity text",
      activityPlaceholderNone: "Choose an activity type",
      activityPlaceholderExample: "e.g. /help or server tickets",
      presenceHint: "Updates apply live while the bot is connected and persist across restarts.",
      presenceSaved: "Presence saved",
      savePresence: "Save presence",
      statuses: {
        online: "Online",
        idle: "Idle",
        dnd: "Do Not Disturb",
        invisible: "Invisible",
      },
      activities: {
        none: "None",
        playing: "Playing",
        listening: "Listening to",
        watching: "Watching",
        competing: "Competing in",
        custom: "Custom Status",
      },
      tokenTitle: "Bot token",
      tokenDescription:
        "If you reset your bot token in the Discord Developer Portal, paste the replacement here without losing your blocks or variables.",
      discordBotPage: "Discord Bot page",
      tokenPlaceholder: "Paste replacement bot token…",
      showToken: "Show bot token",
      hideToken: "Hide bot token",
      replaceToken: "Replace token",
      tokenReplaced: "Token replaced and verified with Discord.",
      interactionsTitle: "HTTP interactions",
      interactionsDescription:
        "Discord sends slash commands, buttons, menus, and modals to this URL. The bot cannot answer them until Discord has verified it.",
      interactionsEndpointLabel: "Interactions Endpoint URL",
      interactionsVerified: "Verified by Discord",
      interactionsWaiting: "Waiting for Discord",
      copyEndpoint: "Copy URL",
      interactionsStepOne: "Open this application's General Information page:",
      interactionsStepTwo:
        "Paste this URL into Interactions Endpoint URL and save the application.",
      interactionsStepThree:
        "Discord verifies the URL immediately; return here after the check succeeds.",
      secretsTitle: "HTTP secrets",
      secretsDescription:
        "Encrypted values for outbound HTTP requests. They are never shown again after saving.",
      secretNameLabel: "Secret name",
      secretNamePlaceholder: "weather_api",
      secretValueLabel: "Secret value",
      secretValuePlaceholder: "Paste an API key or token…",
      saveSecret: "Save secret",
      deleteSecret: "Remove",
      secretsHint:
        "Use {secret:name} in an HTTP header, text body, or Bearer/Basic authentication. Secrets are redacted from logs.",
      webhooksTitle: "Incoming webhooks",
      webhooksDescription:
        "Receive HTTP POST requests from external services and manage HMAC-SHA256 signing secrets.",
      webhooksEmpty:
        'Add a "when webhook … is received" trigger in the block editor and save to create an endpoint.',
      webhookSecretConfigured: "Secret configured",
      webhookSecretMissing: "No secret",
      webhookSecretRequired: "Secret required",
      webhookSecretPlaceholder: "Paste external webhook secret…",
      webhookSaveSecret: "Save secret",
      webhookGenerateSecret: "Generate",
      webhookDeleteSecret: "Remove secret",
      webhookGeneratedNotice: "Copy this generated secret now — it will not be shown again.",
      webhookOrphanedBadge: "Not in saved program",
      openDeveloperPortal: "Discord Developer Portal",
      serversTitle: "Servers",
      serversDescription:
        "Invite the bot with permissions automatically matched to the blocks in your program.",
      includedPermissions: "Included permissions:",
      corePermissions: "Core messages & roles",
      intentsTitle: "Privileged intents",
      intentsDescription: "Some triggers need Discord's permission to receive their events.",
      refreshStatus: "Refresh status",
      membersIntent: "Server Members Intent",
      membersIntentDesc: "Needed by member join, member leave, and member update triggers.",
      messageIntent: "Message Content Intent",
      messageIntentDesc: "Needed by message contains and message edit triggers.",
      openIntents: "Open the bot's intents",
      checking: "Checking…",
      enabledOnDiscord: "Enabled on Discord",
      requiredByTriggers: "Required by triggers",
      disabledNotUsed: "Disabled (not used)",
      removeTitle: "Remove the bot",
      removeDescription:
        "Disblock stops hosting it and deletes its slash commands from Discord. The bot itself stays in the developer portal.",
      remove: "Remove",
      removeConfirmDesc:
        "Disblock will stop hosting this bot and delete its slash commands from Discord. The application stays in your Discord Developer Portal.",
      cancel: "Cancel",
      removeBot: "Remove bot",
    },
    editor: {
      blockEditorTitle: "Block editor",
      history: "History",
      templates: "Templates",
      save: "Save",
      findBlock: "Find block",
      jump: "Jump",
      outline: "Outline",
      embedBuilder: "Embed Builder",
      importExport: "Import / Export",
      docs: "Docs",
      valid: "Valid",
      preview: "Preview",
      simulate: "Simulate",
      json: "JSON",
      block: "Block",
      hideRightPanel: "Hide right panel",
      undo: "Undo",
      undoTitle: "Undo (⌘Z / Ctrl+Z)",
      redo: "Redo",
      redoTitle: "Redo (⌘⇧Z / Ctrl+Shift+Z)",
      findBlockTitle: "Find and insert a block (⌘K / Ctrl+K)",
      helpers: "Subflow library",
      helpersTitle: "Add a ready-made subflow to this bot, to use and change as you like",
      jumpTitle: "Jump to a block in this workspace (⌘J / Ctrl+J)",
      outlineTitle:
        "Inspect handlers, subflows, variables, and unlinked targets (⌘⇧O / Ctrl+Shift+O)",
      embedBuilderTitle: "Open visual Embed & Rich Message builder",
      importExportTitle: "Import or export .disblock.json workspace",
      docsTitle: "Browse block reference, placeholders, and support guide",
      issues: {
        count: message.en(
          "{errors, plural, =0 {{warnings, plural, one {# warning} other {# warnings}}} one {# error{warnings, plural, =0 {} one { · # warning} other { · # warnings}}} other {# errors{warnings, plural, =0 {} one { · # warning} other { · # warnings}}}}",
          "errors",
          "warnings",
        ),
        listLabel: "Editor validation issues",
        focus: "Focus",
        unattachedTag: "Unattached block",
        unattachedMessage: "This block is not attached to a trigger, so it will not run.",
        loopTag: "Endless loop",
        endlessLoop:
          "Nothing in this loop changes its condition: once it is true, the run fails after the last turn.",
        incompleteTag: "Incomplete block",
        typeTag: "Value type",
        wrongType: message.en(
          "This slot takes {wanted, select, String {a text} Number {a number} Boolean {a yes / no value} Array {a list} other {an object}}, but the block in it gives {got, select, String {a text} Number {a number} Boolean {a yes / no value} Array {a list} other {an object}}.",
          "got",
          "wanted",
        ),
        invalidJson: message.en("This text is not valid JSON: {reason}", "reason"),
      },
      translations: {
        button: "Translations",
        buttonTitle: "Translate the commands into other languages",
        title: "Command translations",
        description:
          "Each member sees your commands in the language of their Discord, if you translate them into it.",
        mainLabel: "Main language",
        mainHint:
          "The one your blocks are written in. Members whose language you do not translate read it too.",
        chooseMain: "Choose a language…",
        setAside: message.en(
          "{count, plural, one {# translation into {language} is} other {# translations into {language} are}} set aside as long as it is the main language.",
          "count",
          "language",
        ),
        languagesLabel: "Translations",
        addLanguage: "Add a language…",
        missing: message.en("{count} missing", "count"),
        complete: "complete",
        commandLabel: "Command to translate",
        allCommands: "All commands",
        onlyMissing: "Missing only",
        inputLabel: message.en("{role} “{original}” in {language}", "role", "original", "language"),
        roles: {
          command: "Command",
          group: "Group",
          subcommand: "Subcommand",
          menu: "Menu entry",
          description: "Description",
          option: "Option",
          option_description: "Description",
          choice: "Choice",
        },
        menus: { user_menu: "Member menu", message_menu: "Message menu" },
        preview: message.en("What a member reads in {language}", "language"),
        noCommands: "No command to translate yet. Add a command block first.",
        noMain: "First choose the language your commands are written in.",
        noLanguage: "Now add a language to translate your commands into.",
        allTranslated: message.en("Everything here is translated into {language}.", "language"),
        removeLanguage: message.en("Remove {language}", "language"),
        confirmRemoval: message.en(
          "Remove {language} from every command? {count, plural, one {# translation will be deleted. Undo brings it back.} other {# translations will be deleted. Undo brings them back.}}",
          "language",
          "count",
        ),
        remove: "Remove",
        keep: "Keep",
        tag: "Translation",
        issue: message.en(
          "“{original}” in {language}: {problem}",
          "original",
          "language",
          "problem",
        ),
        problems: {
          empty: "this translation is empty.",
          tooLong: message.en("{max} characters at most ({length} now).", "length", "max"),
          characters: "only lowercase letters, digits, - _ and '.",
          clash: "another name next to it reads the same in this language.",
          unknownLocale: "Discord does not translate commands into this language.",
          conflict: message.en(
            "two subcommands translate it differently: “{first}” and “{second}”.",
            "first",
            "second",
          ),
        },
      },
      variables: {
        tag: "Variable",
        problems: {
          unknown: message.en(
            "{suggestion, select, none {{token} is not a variable: it will show as typed.} other {{token} is not a variable. Did you mean {suggestion}?}}",
            "token",
            "suggestion",
          ),
          unavailable: message.en(
            "{token} does not exist with this trigger: it will show as typed.",
            "token",
          ),
          needsBlock: message.en(
            '{token} needs a "{block}" block before this one.',
            "token",
            "block",
          ),
          unknownOption: message.en(
            'This command has no option named "{name}": it will be empty.',
            "_token",
            "name",
          ),
          unknownField: message.en(
            'The form has no field with the ID "{name}": it will be empty.',
            "_token",
            "name",
          ),
          setLater: message.en(
            'The variable "{name}" is not set yet here: it will be empty. Set it before this block.',
            "_token",
            "name",
          ),
          neverSet: message.en(
            'No block sets the variable "{name}" in this scope: it will be empty.',
            "_token",
            "name",
          ),
          tooEarly: message.en(
            "{token} is only filled in messages sent afterwards. Here, it stays as typed.",
            "token",
          ),
          fixedField: message.en(
            "This field does not take variables: {token} will stay as typed.",
            "token",
          ),
          secret: message.en("{token} is only filled in HTTP requests.", "token"),
        },
        types: {
          String: "text",
          Number: "number",
          Boolean: "yes / no",
          Array: "list",
          Object: "object",
        },
        sometimes: "sometimes empty",
        sometimesTitle: "Depending on the event or the path taken, this variable may hold nothing.",
        insert: "Insert a variable",
        insertHint: "or type {",
        search: "Search a variable",
        noMatch: message.en("No variable here matches “{query}”.", "query"),
        none: "No variable is available here.",
        example: message.en("e.g. {value}", "value"),
        keys: "↑ ↓ choose · Enter insert · Esc close",
        textLabel: "Text",
        format: {
          label: "Discord formatting",
          bold: "Bold",
          italic: "Italic",
          underline: "Underline",
          strike: "Strikethrough",
          spoiler: "Spoiler",
          code: "Code",
          codeBlock: "Code block",
          quote: "Quote",
          list: "List",
          link: "Link",
        },
        done: "Done",
        list: {
          button: "Variables",
          buttonTitle: "Browse all variables",
          title: "Variables",
          description:
            "Everything a text can show between braces. The editor only offers those available where you write.",
          all: "All",
          copy: "Copy",
          copied: "Copied",
          copyToken: message.en("Copy {token}", "token"),
        },
        picker: {
          search: {
            channel: "Channel name or ID",
            role: "Role name or ID",
            member: "Member name or ID",
          },
          fromBot: "From your servers",
          noServer: "Invite the bot to a server to choose from its list, or paste an ID.",
          empty: {
            channel: "The bot sees no channel on your servers.",
            role: "Your servers have no role to choose from.",
            member:
              "To list members, turn on the Server Members intent. An ID or a variable works without it.",
          },
          noMatch: message.en("Nothing on your servers matches “{query}”.", "query"),
          more: message.en("{count} more: refine your search.", "count"),
        },
      },
      fields: {
        colour: {
          label: "Colour",
          presets: "Common colours",
          custom: "Another colour",
          clear: "No colour",
        },
        emoji: {
          label: "Emoji",
          custom: "Type a name to search, or paste a server emoji (<:name:ID>).",
          noMatch: message.en(
            "No emoji in this list matches “{query}”. You can paste any other.",
            "query",
          ),
        },
        choices: {
          title: { channelTypes: "Channel types", fileTypes: "File types" },
          hint: {
            channelTypes: "Members can only choose these channels. Tick none to allow them all.",
            fileTypes: "Members can only send these files. Tick none to allow them all.",
          },
          custom: "Another type: .psd, .svg…",
          add: "Add",
          remove: message.en("Remove {value}", "value"),
          invalid: "Type an extension, such as .psd. Discord does not filter by this MIME type.",
          full: message.en("Discord takes {max} types at most.", "max"),
        },
      },
      status: {
        savedLive: "Saved and live",
        savedTest: "Saved and live in test",
        promote: "Promote to production",
        checkingIntents: "Checking intents…",
        saving: "Saving…",
        saveFailed: "Could not save",
        intentsCheckFailed: "Could not check intents",
        previewFailed: "Could not generate preview.",
        servers: message.en("{count, plural, one {# server} other {# servers}}", "count"),
        syncDiscord: "Sync Discord",
        syncTitle: "Reload Discord servers, channels, and roles",
        costTitle: "An estimate: loops and conditions can change what a run really uses.",
      },
      missingIntents: {
        title: message.en(
          "{count, plural, one {Missing Discord intent} other {Missing Discord intents}}",
          "count",
        ),
        open: "Open Discord intents",
        recheck: "Re-check",
        and: "and",
        enableBefore: message.en("Enable {labels} under ", "labels"),
        enableAfter: " before saving.",
      },
      draft: {
        title: "Another draft of these blocks exists",
        body: "It was edited separately, on another device or before the bot was last saved. Opening it replaces the blocks on screen.",
        discard: "Discard it",
        restore: "Open that draft",
        status: {
          notLive: "Not live yet",
          notLiveTitle: "Your bot keeps running its last saved version until you click Save.",
          saving: "Saving draft…",
          saved: "Draft saved, not live yet",
          local: "Draft saved on this device only",
          localTitle:
            "Your account could not be reached. The draft is safe in this browser and will be sent as soon as possible.",
        },
      },
      assistantChange: {
        title: "Your browser's assistant changed the blocks",
        description: (changed) => `${changed}. Check them: your bot only changes when you save.`,
        undo: "Undo",
        dismiss: "Got it",
      },
      openedVersion: {
        title: (version) => `Version ${version} was saved through the API`,
        online:
          "It is live. Its blocks were made from its program: arrange them as you like, your bot only changes when you save.",
        notOnline:
          "Its blocks were made from its program. It is not live yet: save to put it live.",
        incomplete: (parts) =>
          `The blocks cannot show everything it does in ${parts}. Saving them drops what is missing.`,
        failure: (reason) =>
          `It has no blocks: ${reason}. Those below are from the version before it, and saving them replaces it.`,
        dismiss: "Got it",
      },
      conflict: {
        title: (version) => `Version ${version} was saved while you were editing`,
        body: "Your blocks do not have its changes. Open it to see them: your blocks stay in a draft you can go back to.",
        open: (version) => `Open version ${version}`,
        replace: "Replace it with mine",
      },
      panes: {
        label: "Editor panes",
        blocks: "Blocks",
        inspector: "Preview & Test",
      },
      canvas: {
        label: "Canvas view",
        zoomOut: "Zoom out",
        zoomIn: "Zoom in",
        resetZoom: "Reset zoom to 100%",
        fit: "Zoom to fit",
        fitTitle: "Fit all blocks in view",
        cleanUp: "Clean up blocks",
        cleanUpTitle: "Tidy up workspace layout",
        expandAll: "Expand all handlers",
        collapseAll: "Collapse all handlers",
        expandAllTitle: "Expand all top-level blocks",
        collapseAllTitle: "Collapse all top-level blocks",
        enableSnap: "Enable grid snap",
        disableSnap: "Disable grid snap",
        snapOnTitle: "Snap to grid enabled (click to toggle)",
        snapOffTitle: "Snap to grid disabled",
        shortcuts: "Keyboard shortcuts",
        shortcutsTitle: "Keyboard shortcuts (?)",
        inspector: "Inspector",
        inspectorTitle: "Show Preview, Simulator & JSON panel",
      },
      extractSubflow: {
        title: "Extract chain to Subflow",
        description: "Move this block and everything connected below it into a reusable subflow.",
        nameLabel: "Subflow name",
        normalizedId: "Normalized ID:",
        cancel: "Cancel",
        submit: "Extract subflow",
      },
      outlineDialog: {
        title: "Workspace outline",
        description:
          "Inspect all triggers, reusable subflows, variables, and unlinked button/menu/modal targets.",
        tabsLabel: "Outline sections",
        handlersTab: message.en("Handlers & Subflows ({count})", "count"),
        variablesTab: message.en("Variables ({count})", "count"),
        orphansTab: message.en("Unlinked targets ({count})", "count"),
        triggers: message.en("Triggers ({count})", "count"),
        noTriggers: "No triggers yet. Drag a block from Triggers or apply a template.",
        disabled: "Disabled",
        collapsed: "Collapsed",
        topLevelSteps: message.en(
          "{count, plural, one {# top-level step} other {# top-level steps}}",
          "count",
        ),
        focus: "Focus",
        subflows: message.en("Subflows ({count})", "count"),
        noSubflows:
          "No subflows defined yet. Add a subflow block from “Subflows & tasks” to reuse actions.",
        subflowStats: message.en(
          "{steps, plural, one {# step} other {# steps}} · {callers, plural, one {# caller} other {# callers}}",
          "steps",
          "callers",
        ),
        noVariables: "No local, member, or server variables are used in this workspace yet.",
        variableStats: message.en(
          "{writes, plural, one {# write} other {# writes}} · {reads, plural, one {# read} other {# reads}}",
          "writes",
          "reads",
        ),
        notReached: "Not reached by any trigger",
        usedBy: message.en("Used by {triggers}", "triggers"),
        noOrphans: "Every button, select menu, modal, and subflow call has a matching handler.",
        source: "Source",
        orphanLabel: {
          missing_button_handler: "Unlinked button click ID",
          missing_select_handler: "Unlinked select menu ID",
          missing_modal_handler: "Unlinked modal ID",
          missing_subflow_def: "Missing subflow definition",
        },
        orphanCreate: {
          missing_button_handler: "Create button trigger",
          missing_select_handler: "Create select trigger",
          missing_modal_handler: "Create modal trigger",
          missing_subflow_def: "Create subflow",
        },
      },
      inspector: {
        label: "Preview and debug",
        tabsLabel: "Inspector tabs",
        formatLabel: "Preview format",
        sampleMessages: message.en(
          "{count, plural, one {# message} other {# messages}} · sample values",
          "count",
        ),
        programSummary: message.en(
          "{handlers, plural, one {# handler} other {# handlers}}{subflows, plural, =0 {} one { · # subflow} other { · # subflows}}",
          "handlers",
          "subflows",
        ),
        noProgram: "No compiled program",
        copied: "Copied",
        copyJson: "Copy JSON",
        nothingCompiled: "Nothing compiled yet",
        nothingCompiledBody: "Complete the incomplete blocks to inspect the compiled program.",
        loadingSimulator: "Loading simulator…",
        active: "Active",
        disabled: "Disabled",
        defaultDescription: "Use this block to define part of your bot's behavior.",
        testTrigger: "Test this trigger",
        duplicate: "Duplicate",
        enable: "Enable",
        disable: "Disable",
        capability: "Discord capability",
        resource: "Resource",
        event: "Event",
        endpoint: "Endpoint",
        intents: "Intents",
        permissions: "Permissions",
        data: "Data",
        limits: "Limits",
        privileged: "Privileged intent required in the Discord Developer Portal.",
        noBlock: "No block selected",
        noBlockBody: "Select a block on the canvas to inspect it and access quick actions.",
      },
      discordPreview: {
        label: "Discord preview",
        title: "Live Discord preview",
        subtitle: "Sample values replace dynamic placeholders.",
        messages: message.en("{count, plural, one {# message} other {# messages}}", "count"),
        when: message.en("when {trigger}", "trigger"),
        onlyYou: "Only you",
        locate: "Locate block",
        locateTitle: "Jump to source block on canvas",
        incomplete: "Finish the incomplete connected block to refresh the preview.",
        empty: "Add a reply, message, modal, or direct-message block to see it here.",
        staticFooter: "Static preview — use Simulate to click buttons, menus and modals.",
        previewOnlyFooter: "Preview only — buttons, menus, and modals are not interactive.",
      },
      insights: {
        subflowTag: "Subflow",
        variableTag: "Variable",
        unreachableSubflow: message.en("No trigger runs subflow “{name}”.", "name"),
        calledOnlyByUnreachable: message.en(
          "Subflow “{name}” is only called by subflows that no trigger runs.",
          "name",
        ),
        variable: {
          local: "Run variable",
          bot: "Bot variable",
          guild: "Server variable",
          channel: "Channel variable",
          member: "Member variable",
          user: "User variable",
          message: "Message variable",
          server: "Server variable",
        },
        neverRead: message.en("{variable} “{name}” is written but never read.", "variable", "name"),
        neverWritten: message.en(
          "{variable} “{name}” is read but never written, so it stays empty.",
          "variable",
          "name",
        ),
      },
      rename: {
        action: "Rename",
        menuItem: "Rename variable…",
        fieldLabel: message.en("New name for {name}", "name"),
        submit: "Rename",
        cancel: "Cancel",
        invalid: "Use lowercase letters, digits and _, 32 characters at most.",
        unchanged: "Type a different name.",
        taken: message.en("“{name}” already exists in this scope.", "name"),
        done: message.en(
          "Renamed “{from}” to “{to}” in {blocks, plural, one {# block} other {# blocks}}{placeholders, plural, =0 {.} one {, # placeholder included.} other {, # placeholders included.}}",
          "from",
          "to",
          "blocks",
          "placeholders",
        ),
      },
      search: {
        title: "Search",
        description:
          "Find a block or snippet to insert, a template, a placeholder or a help article, or jump to a block of this bot.",
        shortcut: "Search blocks, templates, placeholders and docs (also /)",
        modeAll: "Everything",
        modeWorkspace: message.en("In workspace ({count})", "count"),
        modeSnippets: message.en("Snippets ({count})", "count"),
        results: message.en("{count, plural, one {# result} other {# results}}", "count"),
        inputLabelAll: "Search blocks, snippets, templates, placeholders and docs",
        inputLabelSnippets: "Search snippets",
        inputLabelWorkspace: "Search blocks in workspace",
        placeholderAll: "What should the bot do? “when someone joins”, “ban”, “cooldown”…",
        placeholderSnippets: "Search reusable block snippets (guard, embed, confirm, XP)…",
        placeholderWorkspace: "Filter triggers or blocks in this bot…",
        categoryFilter: "Filter blocks by category",
        allCategories: "All",
        listAll: "Search results",
        listSnippets: "Snippets",
        listWorkspace: "Blocks in workspace",
        emptyAll: "Nothing matches that search.",
        emptySnippets: "No snippets match that search.",
        emptyWorkspace: "No blocks in this workspace match that filter.",
        groups: {
          block: "Blocks",
          snippet: "Snippets",
          template: "Templates",
          placeholder: "Placeholders",
          doc: "Docs",
        },
        insert: "Insert",
        insertSnippet: "Insert snippet",
        jump: "Jump",
        openTemplate: "Open template",
        copy: "Copy",
        copied: message.en("{token} copied.", "token"),
        copyFailed: "Could not copy: select the placeholder and copy it by hand.",
        openDoc: "Open in a new tab",
        disabled: "Disabled",
        meaning: "Searches by meaning too, in English and French.",
        tip: "Tip: select a block first to auto-connect new actions, options, embeds, or buttons.",
        navigate: "navigate",
        select: "select",
        close: "close",
      },
    },
    blockHelp: {
      docsLink: message.en("Documentation of {label}", "label"),
      referenceTitle: "Block reference",
      referenceText: "Every block by category: what it does, its plan and its Discord intents.",
      troubleshootingTitle: "Troubleshooting",
      troubleshootingText:
        "Commands that don't show up, triggers that never fire, missing permissions, rejected tokens.",
      helpCenterTitle: "Help center",
      helpCenterText: "Search every guide: setup, triggers, variables, plans and limits.",
    },
    plans: {
      names: PLAN_NAMES,
      paidBadge: "Starter+",
      paidBlockHint:
        "Needs Starter, Pro, Ultra or Max: Free and Nano bots answer interactions only.",
      inspectorTitle: "Plan",
      inspectorPaid: "Starter, Pro, Ultra or Max",
      inspectorEveryPlan: "Every plan",
      inspectorLocked: message.en(
        "This bot is on {plan}: it can't save this block until it is upgraded.",
        "plan",
      ),
      upgradeBot: "Upgrade this bot",
      blockDocs: "Block docs",
      graceNotice: message.en(
        "This bot is on Free, which answers interactions only. Its gateway events keep running until {date}; upgrade it to keep them after that.",
        "date",
      ),
      serverLimitNotice: message.en(
        "This bot is in {servers, number} servers and its plan allows {limit, number}. It ignores events and answers commands with a notice until it is upgraded or leaves servers.",
        "servers",
        "limit",
      ),
      presenceLocked:
        "Free bots show “Made by Disblock” in their bio, and as their status when they have one. A custom status and activity need Starter, Pro, Ultra or Max.",
      watermarkNote: "Free bots add “Made with Disblock” at the end of their embeds and layouts.",
      removeWatermark: "Remove it",
    },
    templates: {
      title: "Ready-made templates",
      description: "Start with a complete bot setup or append blocks below your existing triggers.",
      listLabel: "Available templates",
      freeBadge: "Free",
      needsIntents: message.en("Needs {intents}", "intents"),
      intentsDisabled: message.en(
        "Disabled on Discord: enable {intents} in the Discord developer portal before saving.",
        "intents",
      ),
      intentsRequired: message.en("Requires {intents} in Discord.", "intents"),
      paidTitle: "This template needs Starter, Pro, Ultra or Max",
      paidBody:
        "It listens to server events, and Free and Nano bots answer interactions only: slash commands, buttons and menus.",
      useFreeVersion: message.en("Use the Free version: {name}", "name"),
      quickSetup: "Quick setup (optional)",
      quickSetupHint:
        "Pick from your bot's Discord servers or paste IDs now — you can edit them on the blocks anytime.",
      pick: message.en("Pick {label}", "label"),
      chooseChannel: "Choose a channel…",
      chooseRole: "Choose a role…",
      replaceWarning:
        "This will replace your current blocks in the editor. Click Confirm replace or Cancel.",
      confirmReplace: "Confirm replace",
      cancel: "Cancel",
      replaceCurrent: "Replace current blocks",
      addToWorkspace: "Add to workspace",
      addBelowStarter: "Add below starter",
      useTemplate: "Use template",
    },
    waitlist: {
      title: "You're on the waiting list",
      body: message.en(
        "Free hosting is full for now. You are number {position} in line: your bots start as soon as a place frees up, and you can build and test them meanwhile. A bot on a paid plan starts right away.",
        "position",
      ),
    },
    environments: {
      loadFailed: "Could not load environments.",
      loadEnvironmentFailed: "Could not load this environment.",
      deployFailed: "Could not deploy this version.",
      rollbackFailed: "Could not roll back this deployment.",
      promoteFailed: "Could not promote test to production.",
      configureFailed: "Could not configure the test application.",
      name: message.en(
        "{slug, select, production {Production} test {Test} other {{slug}}}",
        "slug",
      ),
      application: message.en("Application {applicationId}", "applicationId"),
      liveVersion: "Live version",
      notDeployed: "Not deployed",
      version: message.en("Version {version}", "version"),
      prunedVersion: "Deleted version",
      deployVersion: message.en("Deploy version {version}", "version"),
      noSavedVersion: "No saved version",
      promote: "Promote to production",
      commandsEmpty: "Discord has not reported any command for this environment yet.",
      installationTitle: "Installation",
      installationIntro:
        "Where people can add this environment's Discord application. Discord only registers a command whose installation type the application allows.",
      installationLoading: "Reading the application's settings…",
      loadInstallationFailed: "Could not read the application's installation settings.",
      installationFailed: "Could not change the installation settings.",
      guildInstallLabel: "Servers",
      guildInstallHint: "Server admins add the bot to their server.",
      userInstallLabel: "Users",
      userInstallHint:
        "People add the app to their account and use its commands anywhere, even where the bot is not.",
      installationInUse: "Used by the live version",
      guildInstallMissing:
        "The live version has commands installed in servers, but the application does not allow it: turn it on so Discord registers them.",
      userInstallMissing:
        "The live version has commands installed by users, but the application does not allow it: turn it on so Discord registers them.",
      targetsTitle: "Servers per command",
      targetsIntro:
        "A command is global by default. Limit it to chosen servers: Discord updates server commands instantly, and nobody sees them anywhere else.",
      targetsEmpty: "Deploy a version to choose where its commands are registered.",
      targetsLoading: "Loading commands…",
      targetModeLabel: message.en("Where {name} is registered", "name"),
      targetGlobal: "Global",
      targetServers: "Servers",
      notTargetable:
        "Global only: it runs in DMs or for users who installed the app, which a server command cannot do.",
      serversUnavailable: "Could not list the bot's servers: enter their IDs.",
      serverIdLabel: message.en("Server ID for {name}", "name"),
      serverIdPlaceholder: "Server ID",
      addServer: "Add",
      removeServer: message.en("Remove {name}", "name"),
      invalidServerId: "Enter a Discord server ID: 17 to 20 digits.",
      noServerSelected: message.en(
        "Pick at least one server for {names}, or keep it global.",
        "names",
      ),
      targetsLimit: message.en(
        "{count} of {max} servers used in this environment.",
        "count",
        "max",
      ),
      saveTargets: "Save and register",
      targetsSaved: "Discord registered the commands where you chose.",
      targetsFailed: "Could not register the commands.",
      globalScope: "Global",
      serverScope: message.en("Server {guildId}", "guildId"),
      commandKind: message.en(
        "{kind, select, chat_input {Slash command} user {User menu} message {Message menu} other {{kind}}}",
        "kind",
      ),
      historyTitle: "Deployment history",
      historyEmpty: "No deployment has been recorded.",
      outcome: message.en(
        "{outcome, select, succeeded {Succeeded} failed {Failed} other {{outcome}}}",
        "outcome",
      ),
      setupNotice:
        "Use a separate Discord application. Its commands, gateway presence and interactions stay isolated from production. The production application cannot be reused here.",
      tokenLabel: "Test application bot token",
      tokenPlaceholder: "Paste the token from the Discord Developer Portal",
      configure: "Configure test",
      pickerLabel: "Environment",
      testDataNotice:
        "Test keeps its own runs, variables, secrets, tasks and webhooks: nothing here reaches production.",
    },
    botPages: {
      copy: "Copy",
      copied: "Copied",
      refresh: "Refresh",
      overview: {
        openEditor: "Open the editor",
        programTitle: "What your bot does",
        programDescription:
          "Every trigger your bot reacts to. Click one to try it in the simulator.",
        testInSimulator: "Try in the simulator",
        emptyTitle: "Your bot does not react to anything yet",
        emptyBody:
          "Add a slash command, a message trigger or a schedule in the editor, or start from a ready-made template.",
        startFromTemplate: "Start from a template",
        triggerGroups: {
          commands: "Commands",
          interactions: "Buttons, menus and forms",
          messages: "Messages and reactions",
          members: "Members and voice",
          server: "Server and moderation",
          schedules: "Schedules",
        },
        subflows: "Reusable flows",
        openInSimulator: message.en("Try {trigger} in the simulator", "trigger"),
        recentTitle: "Recent runs",
        viewAllActivity: "All activity",
        healthyRuns: message.en(
          "{runs, plural, one {# recent run} other {# recent runs}}, no errors",
          "runs",
        ),
        failedRuns: message.en(
          "{failed, plural, one {# error} other {# errors}} in the last {runs} runs",
          "failed",
          "runs",
        ),
        checklistTitle: "Get your bot ready",
        checklistProgress: message.en("{done} of {total} done", "done", "total"),
        checkTrigger: "Give it something to do",
        checkTriggerAction: "Open the editor",
        checkEndpoint: "Connect the interactions endpoint",
        checkEndpointAction: "Set it up",
        checkIntents: "Turn on the Discord intents it needs",
        checkIntentsAction: "Check intents",
        checkServer: "Add it to a server",
        checkServerAction: "Invite",
        checkRunning: "Start it",
        checkRunningAction: "Start",
        usageTitle: "This month",
        runsThisMonth: "DCU",
        servers: "Servers",
        plan: "Plan",
        changePlan: "Change plan",
        detailsTitle: "Details",
        applicationId: "Application ID",
        addedOn: "Added on",
      },
      activity: {
        title: "Activity",
        description: "Every time one of your triggers ran, whether it worked, and why it failed.",
        windowLabel: "Time range",
        windowDays: message.en("{days} days", "days"),
        logTitle: "Run log",
        logDescription: message.en(
          "The last {count} runs, newest first. Open one to see its error or replay it in the simulator.",
          "count",
        ),
        statusFilter: "Filter by result",
        triggerFilter: "Filter by trigger",
        dailyChart: message.en("Runs per day over the last {days} days", "days"),
        dayTooltip: message.en("{day}: {runs} runs, {failed} failed", "day", "runs", "failed"),
        peak: message.en("Peak {runs} a day", "runs"),
      },
      deployments: {
        title: "Deployments",
        description:
          "Each save in the editor creates a version. Choose which version runs in each environment, and roll back if something breaks.",
        updated: message.en("Updated {date}", "date"),
        upToDate: "Latest version is live",
        rollBackTo: message.en("Roll back to version {version}", "version"),
        promoteHint: "Send what runs in test to production.",
        testTitle: "Test",
        testBody:
          "Try changes on a second Discord application before your members see them. It needs its own bot token.",
        removeTest: "Remove the test bot",
        removeTestDescription:
          "It goes offline, its commands leave Discord, and its data is deleted: variables, secrets and history. Saved versions and production do not change. To take it out of a server, kick it in Discord.",
        removeTestSaves:
          "Without a test bot, each save in the editor goes live in production at once.",
        removeTestFailed: "Could not remove the test bot.",
        detailsTitle: "Commands and history",
        registeredTitle: "Registered on Discord",
        registeredDescription: "What Discord has for this environment right now.",
        historyDescription: "The last deployments of this environment.",
      },
      analytics: {
        title: "Analytics",
        description: "How much your bot is used, how fast it answers, and what fails.",
        tabsLabel: "Analytics sections",
        logs: "Logs",
        traces: "Traces",
        monitoring: "Monitoring",
        lastDay: "24 hours",
        rangeKept: message.en("Your plan keeps {days} days of history.", "days"),
        loadFailed: "Could not load these figures.",
        compared: "Changes are measured against the period before.",
        median: "Median duration",
        runsChart: "Runs over time",
        durationChart: "Duration over time",
        showTable: "Show as a table",
        time: "Time",
        errorsTitle: "Most frequent errors",
        errorsEmpty: "No error over this period.",
        lastSeen: message.en("Last seen {date}", "date"),
        actionsTitle: "Slowest actions",
        actionsDescription: "P95 duration over the latest runs.",
        actionsEmpty: "The duration of each action shows up here after your bot's next runs.",
        countersTitle: "Counters",
        countersDescription: "Totals of your counter blocks since they were first used.",
        logsDescription:
          "What your log, trace and duration blocks wrote, and every run that failed.",
        logsEmpty: "Nothing in the log yet. Add a log block in the editor to write here.",
        logsSearch: "Search the log…",
        tracesDescription:
          "Open a run to see each of its actions, how long it took and where it failed.",
        sortLabel: "Sort runs",
        newest: "Newest",
        slowest: "Slowest",
        noTrace: "No action recorded: this run did none, or it is older than traces.",
        loadMore: "Show more",
        status: "Status",
        lastRun: "Last run",
        lastFailure: "Last failure",
        never: "Never",
        lastHour: "Last hour",
        runsAndFailed: message.en("{runs} runs, {failed} failed", "runs", "failed"),
        connections: "Discord gateway connections",
        lastEvent: "Last event received",
        pendingTasks: "Waiting tasks",
        historyKept: "History kept",
      },
      servers: {
        title: "Servers",
        description: "Every Discord server your bot is in. Open one to see its details.",
        members: "Members",
        online: "Online",
        administrator: "Administrator",
        search: "Search by name or ID",
        sortLabel: "Sort servers",
        sortName: "Name",
        partial: "Totals, search and sorting only cover the servers loaded so far.",
        loadMore: "Load more servers",
        loadFailed: "Could not load the servers.",
        empty: "Your bot is not in any server yet.",
        noMatch: "No server matches your search.",
        owner: "Owner",
        joined: "Bot added on",
        created: "Created on",
        language: "Main language",
        channels: "Channels",
        roles: "Roles",
        boosts: "Boosts",
        boostsValue: message.en("{count} (level {level})", "count", "level"),
        serverId: "Server ID",
        copyId: "Copy ID",
        openInDiscord: "Open in Discord",
        runs: "Runs",
        nickname: "Nickname",
        botRoles: "The bot's roles",
        noRoles: "None besides @everyone",
        permissions: "The bot's permissions",
        missing: message.en("The bot may lack permissions it needs: {permissions}.", "permissions"),
        activityTitle: message.en("Runs in this server over the last {days} days", "days"),
        lastRun: "Last run",
        noRuns: "No run recorded in this server yet.",
      },
      settings: {
        title: "Settings",
        description: "How your bot looks on Discord, how it connects, and what it can reach.",
        tabsLabel: "Settings sections",
        tabs: {
          general: "General",
          discord: "Discord connection",
          integrations: "Secrets and incoming webhooks",
          webhooks: "Outgoing webhooks",
        },
        identityTitle: "Discord application",
        identityDescription: "The application this bot belongs to on the Discord Developer Portal.",
        developerPortal: "Open in the Developer Portal",
        dangerTitle: "Danger zone",
        environmentHint: "Secrets and webhooks are kept apart for each environment.",
      },
      billing: {
        title: "Plan and usage",
        description: "What this bot uses this month, and what each plan includes.",
      },
    },
    tokenRejected: {
      status: "Invalid token",
      title: "Discord rejects this bot's token",
      body: "It was reset, or the bot was deleted from the Developer Portal. Until you replace it, the bot cannot act on Discord and its changes do not go live.",
      action: "Replace the token",
      test: "Discord rejects the token of the test application. Paste its current token to bring it back.",
      checklist: "Give the bot a valid token",
    },
    suspension: {
      title: "Disblock suspended this bot",
      rateLimit:
        "It ran more times a minute than its plan allows, for several minutes in a row, so it was stopped to protect the service. Fix the loop in its blocks (an event that triggers itself, a schedule that is too frequent), then resume it.",
      admin:
        "Disblock stopped it. Contact support on the Disblock Discord server to have it resumed.",
      note: message.en("Note from Disblock: {note}", "note"),
      resume: "Resume the bot",
      tag: "Suspended",
    },
  },
  fr: {
    nav: {
      bots: "Bots",
      cloud: "Cloud",
      account: "Compte",
      overview: "Aperçu",
      blocks: "Éditeur",
      activity: "Activité",
      analytics: "Statistiques",
      environments: "Déploiements",
      servers: "Serveurs",
      billing: "Offre & usage",
      settings: "Paramètres",
      main: "Principal",
      bot: "Bot",
      switchBot: "Changer de bot",
      yourBots: "Vos bots",
      allBots: "Tous les bots",
      addBot: "Ajouter un bot",
      docsAndHelp: "Docs & Aide",
      signOut: "Se déconnecter",
      languageGroup: "Langue de l'interface",
      betaLead: "Disblock est en ",
      betaBadge: "bêta",
      betaTail: ". L'hébergement est gratuit pendant le développement.",
      yourBotsTitle: "Vos bots — Disblock",
      workspace: "Espace de travail",
      breadcrumb: "Fil d'Ariane",
      themeGroup: "Thème",
      themeNight: "Nuit",
      themeDay: "Jour",
      expandSidebar: "Déplier la barre latérale",
      collapseSidebar: "Replier la barre latérale",
      running: "En marche",
    },
    common: {
      close: "Fermer",
    },
    status: {
      online: "En ligne",
      starting: "Démarrage",
      stopped: "Arrêté",
      error: "Erreur",
    },
    botsPage: {
      title: "Vos bots",
      description: "Gérez vos bots Discord et leur état d'hébergement.",
      newBot: "Nouveau bot",
      noBotTitle: "Aucun bot pour le moment",
      noBotDescription: "Connectez un bot Discord pour le programmer visuellement par blocs.",
      connectFirst: "Connecter votre premier bot",
      statusLabel: "Statut",
      editBlocks: "Éditer les blocs",
      pendingTemplateTitle: message.fr("Ajouter le modèle {name}", "name"),
      pendingTemplateText:
        "Cliquez sur Éditer les blocs du bot qui doit le recevoir : le modèle s'ouvre dans son éditeur.",
      pendingTemplateDismiss: "Plus tard",
      pendingImportTitle: {
        embed: "Ajouter le message du créateur d'embeds",
        components: "Ajouter les composants du créateur de composants",
        command: "Ajouter la commande slash du générateur de commandes",
      },
      pendingImportText: {
        embed:
          "Cliquez sur Éditer les blocs du bot qui doit l'envoyer : le message est ajouté à son éditeur sous forme de bloc.",
        components:
          "Cliquez sur Éditer les blocs du bot qui doit les envoyer : le message est ajouté à son éditeur sous forme de bloc.",
        command:
          "Cliquez sur Éditer les blocs du bot qui doit l'exécuter : le déclencheur est ajouté à son éditeur.",
      },
    },
    connectBot: {
      title: "Connecter un bot",
      tokenDescription: "Disblock héberge le bot et gère désormais ses commandes slash.",
      endpointDescription:
        "Obligatoire : Discord n’envoie les commandes slash, boutons, menus et modales qu’à cette URL.",
      stepToken: "Token du bot",
      stepEndpoint: "Interactions Endpoint URL",
      tokenStepOneLead: "Ouvrez le",
      developerPortal: "portail développeur Discord",
      tokenStepOneTail: "et créez une application, ou choisissez-en une.",
      tokenStepTwoLead: "Dans",
      tokenStepTwoMiddle: ", cliquez sur",
      tokenStepTwoTail: "et copiez-le.",
      tokenStepThree: "Collez le token ci-dessous.",
      tokenLabel: "Token du bot",
      cancel: "Annuler",
      connect: "Connecter",
      connecting: "Connexion…",
      couldNotAdd: "Impossible d’ajouter le bot",
      waiting: "En attente de la vérification de l’URL par Discord…",
      verified: "Discord a vérifié l’URL. Le bot est prêt.",
      finish: "Ouvrir le bot",
      pendingTag: "Configuration requise",
      pendingTitle: "Ajoutez l’Interactions Endpoint URL",
      pendingBody:
        "Discord n’envoie pas les commandes slash, boutons, menus ni modales de ce bot tant que l’URL n’est pas renseignée dans le portail développeur.",
      pendingAction: "La configurer",
    },
    accountPage: {
      title: "Compte & données",
      description: "Téléchargez vos données ou supprimez définitivement votre compte Disblock.",
      exportTitle: "Exporter vos données",
      exportDescription:
        "Téléchargez une copie JSON de votre compte, de la configuration de vos bots, de l'historique d'exécution et des variables enregistrées. Les tokens ne sont jamais inclus. Elle contient aussi des liens vers vos images Cloud, valables 7 jours.",
      downloadExport: "Télécharger l'export",
      deleteTitle: "Supprimer le compte",
      deleteDescription:
        "Supprime définitivement votre compte Disblock, tous vos bots hébergés, programmes, journaux et variables. Les abonnements Stripe actifs sont résiliés avant suppression. Vos images Cloud sont supprimées aussi.",
      deleteAccount: "Supprimer le compte",
      gdprWarning:
        "Effectuez un export au préalable. Les factures conservées par Stripe restent soumises à ses obligations légales.",
      confirmTitle: "Supprimer définitivement votre compte ?",
      confirmDescription:
        "Cette action est irréversible. Vos bots seront arrêtés et leurs commandes slash retirées de Discord.",
      typeToConfirmPrefix: "Saisissez",
      typeToConfirmSuffix: "pour confirmer",
      cancel: "Annuler",
      deletePermanently: "Supprimer définitivement",
      referralTitle: "Parrainage",
      referralDescription:
        "Partagez votre lien personnel. Chaque filleul éligible obtient une remise sur son premier mois et vous recevez des crédits prépayés après son premier abonnement Pro, Ultra ou Max.",
      referralLinkLabel: "Votre lien de parrainage",
      copyReferral: "Copier le lien",
      copiedReferral: "Copié",
      referralBonusHint: message.fr(
        "{reward} de crédits par filleul converti · jusqu'à {cap} récompenses par année UTC.",
        "reward",
        "cap",
      ),
      referralProgress: message.fr(
        "{rewarded} / {cap} récompensés cette année · {earned} gagnés au total",
        "rewarded",
        "cap",
        "earned",
      ),
      referralInvitedBy: message.fr("Parrainé par {username}", "username"),
      referralEmpty: "Aucun parrainage pour l'instant.",
      referralUserCol: "Compte",
      referralStatusCol: "Statut",
      referralRewardCol: "Récompense",
      referralStatusLabels: {
        pending: "En attente de paiement",
        rewarded: "Récompensé",
        rejected: "Refusé",
        capped: "Plafond annuel atteint",
      },
      promoTitle: "Code promo",
      promoDescription: "Appliquez un code campagne pour ajouter des crédits bonus à votre compte.",
      promoPlaceholder: "LAUNCH2026",
      promoApply: "Appliquer",
      promoSuccess: message.fr("{amount} ajoutés via {campaign}.", "amount", "campaign"),
    },
    botHeader: {
      startBot: "Démarrer le bot",
      stopBot: "Arrêter le bot",
      addToServer: "Ajouter à un serveur",
    },
    overview: {
      statusText: {
        online: "Connecté à Discord",
        starting: "Connexion à Discord…",
        stopped: "Arrêté, le bot ne répond pas",
        error: "Arrêté suite à une erreur",
      },
    },
    activity: {
      totalRuns: "Exécutions totales",
      succeeded: "Réussies",
      errorRate: "Taux d'erreur",
      avgDuration: "Durée moy.",
      dailyRuns: "Exécutions par jour",
      success: "Succès",
      failed: "Échecs",
      topTriggers: "Déclencheurs actifs",
      clickToFilter: "Cliquer pour filtrer",
      noWindowRuns: "Aucune exécution enregistrée sur cette période.",
      loading: "Chargement…",
      p95Latency: "Latence P95",
      all: "Tous",
      allTriggers: "Tous les déclencheurs",
      searchPlaceholder: "Rechercher déclencheur ou erreur…",
      searchAria: "Rechercher dans les exécutions",
      clear: "Effacer",
      noMatch: "Aucune exécution ne correspond aux filtres.",
      noRunsYet: "Aucune exécution pour l'instant. Utilisez un déclencheur sur Discord.",
    },
    billing: {
      currentPlan: "Offre actuelle",
      active: "Active",
      freeDescription:
        "Free répond aux commandes slash, boutons, menus et modales. Passez ce bot à une offre payante pour les événements gateway, les tâches planifiées, un statut personnalisé et des limites plus hautes.",
      paidDescription: "Changez ou résiliez son offre depuis le portail de facturation.",
      planSetByTeam:
        "L'équipe Disblock a fixé l'offre de ce bot : elle ne peut pas être changée ici.",
      cancelNotice:
        "Cette offre sera résiliée à la fin de la période en cours. Vous pouvez la reprendre depuis le portail de facturation.",
      pastDue: "Un paiement est requis : en attendant, ce bot fonctionne en Free.",
      billingPeriod: "Période de facturation",
      monthly: "Mensuel",
      yearly: "Annuel",
      perMonth: "par mois",
      perYear: "par an",
      twoMonthsFree: "2 mois offerts",
      choosePlan: message.fr("Choisir {plan}", "plan"),
      changeInPortal: "Changer depuis le portail",
      manageSub: "Gérer l'abonnement",
      plansTitle: "Offres",
      plansDescription:
        "Chaque bot a sa propre offre. Prix TTC ; Stripe affiche les conditions de renouvellement avant le paiement.",
      usageTitle: "Ce mois-ci",
      runsUsed: message.fr("{used} DCU sur {limit}", "used", "limit"),
      extraRuns: message.fr("dont {extra} achetés avec des crédits", "extra"),
      serversTitle: "Serveurs",
      servers: message.fr("{count} serveurs sur {limit}", "count", "limit"),
      serversUnlimited: message.fr("{count} serveurs", "count"),
      serversUnknown: "Nombre de serveurs pas encore vérifié",
      creditsHint:
        "Une exécution coûte 1 DCU, plus 1 ou 2 par grande image dessinée. Au-delà de ses DCU du mois, un bot utilise les crédits de votre compte, par tranches de 1 000 DCU. Sans crédits, ou une fois son plafond dépensé, il s'arrête jusqu'au mois suivant.",
      openCredits: "Crédits et consommation",
      creditCap: {
        title: "Plafond mensuel de crédits",
        description:
          "Le maximum de crédits que ce bot peut dépenser par mois. Une fois le plafond atteint, il s'arrête jusqu'au mois suivant, même s'il reste des crédits sur votre compte.",
        spentWithoutCap: (spent) => `${spent} de crédits dépensés ce mois-ci, sans plafond`,
        spentOfCap: (spent, cap) => `${spent} de crédits dépensés ce mois-ci sur ${cap}`,
        reached:
          "Ce bot est arrêté : il a utilisé ses DCU, et en acheter d'autres dépasserait son plafond. Relevez le plafond pour le relancer tout de suite, ou attendez le mois suivant.",
        label: "Plafond en euros",
        placeholder: "Aucun plafond",
        hint: (max, step) =>
          `Jusqu'à ${max}, par pas de ${step}. À 0, le bot n'utilise jamais de crédits.`,
        save: "Enregistrer le plafond",
        remove: "Retirer le plafond",
        failed: "Impossible d'enregistrer le plafond",
      },
      checkoutSuccess:
        "Paiement reçu. La nouvelle offre s'applique dès que Stripe la confirme, en général en quelques secondes.",
      checkoutCancelled: "Paiement annulé : rien n'a été débité.",
      features: {
        runs: message.fr("{count} DCU par mois", "count"),
        servers: message.fr("Jusqu'à {count} serveurs", "count"),
        unlimitedServers: "Serveurs illimités",
        variables: message.fr("{count} variables enregistrées", "count"),
        unlimitedVariables: "Variables enregistrées illimitées",
        history: message.fr("{days} jours d'historique d'exécution", "days"),
        versions: message.fr("{count} dernières versions du programme", "count"),
        cloud: message.fr("{space} d'images dans votre Cloud", "space"),
        unlimitedVersions: "Toutes les versions du programme",
        interactionsOnly: "Interactions : commandes, boutons, menus, modales",
        gateway: "Événements gateway et tâches planifiées",
        presence: "Statut et activité personnalisés",
        noWatermark: "Sans pied « Made with Disblock »",
        outgoingWebhook: "1 webhook sortant",
        outgoingWebhooks: (count) => `${count} webhooks sortants`,
        prioritySupport: "Support prioritaire",
      },
    },
    apiAccess: {
      title: "API et applications",
      description:
        "Ce qui peut agir sur vos bots en dehors de vous : les applications connectées et vos propres jetons.",
      panelDescription: "Applications connectées et jetons personnels pour l'API Disblock.",
      open: "Gérer les accès",
      scopes: {
        "bots:read": {
          label: "Lire vos bots",
          hint: "Leur nom, leurs programmes, leurs versions et leurs réglages.",
        },
        "logs:read": {
          label: "Lire l'activité",
          hint: "L'historique d'exécution, les erreurs et la consommation.",
        },
        "programs:write": {
          label: "Modifier les programmes",
          hint: "Enregistrer de nouvelles versions, sans les mettre en ligne.",
        },
        "webhooks:manage": {
          label: "Gérer les webhooks",
          hint: "Créer, modifier et supprimer des webhooks.",
        },
        "deploy:test": {
          label: "Déployer en test",
          hint: "Mettre une version en ligne dans l'environnement de test.",
        },
        "deploy:production": {
          label: "Déployer en production",
          hint: "Changer ce que vos bots en ligne font pour leurs membres.",
        },
      },
      sensitive: "Sensible",
      permissions: "Permissions",
      bots: "Bots",
      allBots: "Tous vos bots",
      allBotsHint: "Y compris ceux que vous ajouterez plus tard.",
      chosenBots: "Certains bots seulement",
      chosenBotsHint: "Cochez les bots à partager.",
      noBots: "Vous n'avez pas encore de bot.",
      allBotsShort: "Tous les bots",
      deletedBots: "Bots supprimés",
      assistantTitle: "Connecter un assistant",
      assistantDescription:
        "Votre assistant IA peut trouver pourquoi une exécution a échoué, enregistrer un changement comme nouvelle version et l'essayer en test. Il ne déploie en production que si vous cochez cette permission.",
      assistantCommand: (assistant) => `Commande pour ${assistant}`,
      claudeCodeHint:
        "Lancez cette commande dans un terminal, puis tapez /mcp dans Claude Code pour vous connecter. Elle installe aussi des skills pour réparer et modifier des bots.",
      codexHint:
        "Lancez cette commande dans un terminal : votre navigateur s'ouvre pour vous connecter. Elle installe aussi les skills.",
      otherAssistants: "ChatGPT et autres",
      otherAssistantsHint:
        "Ajoutez cette adresse comme serveur MCP ou comme connecteur dans l'assistant.",
      browserAssistant: "L'assistant de votre navigateur",
      browserAssistantHint:
        "Rien à installer : ouvrez les blocs d'un bot et demandez à l'assistant. Il modifie les blocs sous vos yeux, mais n'enregistre jamais à votre place. Le navigateur doit prendre en charge WebMCP, que Chrome teste encore.",
      serverAddress: "Adresse du serveur MCP",
      appsTitle: "Applications connectées",
      appsDescription: "Les applications autorisées à utiliser l'API Disblock en votre nom.",
      appsEmpty: "Aucune application n'est connectée.",
      disconnect: "Déconnecter",
      disconnectTitle: (name) => `Déconnecter ${name} ?`,
      disconnectDescription:
        "Elle perd son accès immédiatement. Vous pourrez la reconnecter depuis l'application.",
      tokensTitle: "Jetons personnels",
      tokensDescription:
        "Pour vos scripts et votre intégration continue. Un jeton vaut un mot de passe : gardez-le secret.",
      tokensEmpty: "Aucun jeton pour l'instant.",
      newToken: "Nouveau jeton",
      newTokenDescription: "Ne lui donnez que ce dont il a besoin.",
      tokenName: "Nom",
      tokenNamePlaceholder: "Déploiements depuis GitHub",
      expiry: "Expiration",
      expiryDays: (days) => `${days} jours`,
      expiryNever: "Jamais",
      createToken: "Créer le jeton",
      createdTitle: "Votre nouveau jeton",
      createdNotice: "Copiez-le maintenant : il ne sera plus affiché.",
      tokenValue: "Jeton",
      done: "Terminé",
      revoke: "Révoquer",
      revokeTitle: (name) => `Révoquer ${name} ?`,
      revokeDescription:
        "Ce qui utilise ce jeton cesse de fonctionner immédiatement. Cette action est irréversible.",
      cancel: "Annuler",
      createdOn: (date) => `Créé le ${date}`,
      expiresOn: (date) => `Expire le ${date}`,
      expired: "Expiré",
      neverExpires: "N'expire pas",
      lastUsed: (date) => `Dernière utilisation le ${date}`,
      neverUsed: "Jamais utilisé",
      failed: "Une erreur est survenue, réessayez.",
    },
    outgoingWebhooks: {
      title: "Webhooks sortants",
      description:
        "Les adresses que Disblock appelle quand quelque chose arrive à ce bot, en test comme en production. Chaque requête est signée, et renvoyée si l'adresse ne répond pas.",
      add: "Nouveau webhook",
      empty:
        "Aucun webhook. Ajoutez-en un pour être prévenu des déploiements, des erreurs ou d'un token refusé.",
      overLimit:
        "Ce webhook ne reçoit rien : l'offre du bot en compte moins. Désactivez-en un autre, ou améliorez l'offre du bot.",
      seePlans: "Voir les offres",
      used: (count, allowed) => `${count} sur ${allowed} utilisés`,
      events: {
        "deployment.succeeded": {
          label: "Déploiement réussi",
          hint: "Une version est en ligne dans un environnement.",
        },
        "deployment.failed": {
          label: "Déploiement échoué",
          hint: "Une version n'a pas pu être mise en ligne, et pourquoi.",
        },
        "runs.failed": {
          label: "Erreurs",
          hint: "Les exécutions échouées, regroupées en un message toutes les 5 minutes au plus.",
        },
        "token.rejected": {
          label: "Token refusé",
          hint: "Discord n'accepte plus le token du bot.",
        },
        "quota.reached": {
          label: "Limite de DCU atteinte",
          hint: "Le bot a utilisé tous ses DCU du mois, et ses crédits.",
        },
        "bot.suspended": {
          label: "Bot suspendu",
          hint: "Disblock a arrêté le bot, et pourquoi.",
        },
      },
      testEvent: "Test",
      enabled: "Envoyer les événements",
      gaveUp: (date) =>
        `Disblock a désactivé ce webhook le ${date} : son adresse échouait toujours. Corrigez-la, puis réactivez le webhook.`,
      failing: (date) => `Rien n'est arrivé depuis le ${date}. Disblock continue d'essayer.`,
      test: "Envoyer un test",
      edit: "Modifier",
      renew: "Nouveau secret",
      delete: "Supprimer",
      showDeliveries: "Voir les envois",
      hideDeliveries: "Masquer les envois",
      deliveriesTitle: "Derniers envois, gardés 30 jours",
      refresh: "Actualiser",
      noDelivery: "Rien n'a encore été envoyé.",
      statuses: { pending: "En attente", delivered: "Reçu", failed: "Échoué" },
      answered: (status) => `Réponse ${status}`,
      nextAttempt: (date) => `prochain essai le ${date}`,
      replay: "Renvoyer",
      editTitle: "Modifier le webhook",
      formDescription:
        "Votre serveur reçoit une requête POST en JSON pour chaque événement choisi.",
      address: "Adresse",
      addressHint: "Elle commence par https:// et est accessible depuis Internet.",
      eventsTitle: "Événements",
      create: "Créer le webhook",
      save: "Enregistrer",
      cancel: "Annuler",
      done: "Terminé",
      secretTitle: "Secret de signature",
      secretNotice:
        "Copiez ce secret maintenant : il ne sera plus affiché. Il permet à votre serveur de vérifier qu'une requête vient de Disblock.",
      secret: "Secret",
      renewTitle: "Créer un nouveau secret de signature ?",
      renewDescription:
        "Le secret actuel cesse aussitôt de servir : votre serveur refusera les requêtes tant qu'il n'a pas le nouveau.",
      deleteTitle: "Supprimer ce webhook ?",
      deleteDescription: (url) =>
        `${url} ne sera plus appelée, et l'historique de ses envois est effacé.`,
      failed: "Une erreur est survenue, réessayez.",
    },
    authorize: {
      title: (name) => `Autoriser ${name} à utiliser votre compte Disblock ?`,
      signedInAs: (username) => `Connecté en tant que ${username}`,
      verified: (host) => `Publiée par ${host}`,
      unverified:
        "Cette application a choisi son nom elle-même et Disblock ne l'a pas vérifié. Continuez seulement si vous venez de lancer cette demande depuis une application de confiance.",
      returnsToSite: (address) => `Vous reviendrez sur ${address}`,
      returnsToComputer: "Vous reviendrez sur un programme de cet ordinateur",
      never:
        "Elle ne voit jamais les tokens Discord ni les secrets de vos bots, ni votre facturation.",
      revocable: "Vous pourrez la déconnecter à tout moment depuis votre compte.",
      allow: "Autoriser",
      deny: "Refuser",
      chooseOne: "Choisissez au moins une permission et un bot.",
      signInTitle: "Connectez-vous pour continuer",
      signInDescription:
        "Une application demande l'accès à votre compte Disblock. Connectez-vous pour voir ce qu'elle demande.",
      signIn: "Se connecter avec Discord",
      invalidTitle: "Cette demande ne peut pas être approuvée",
      returnToApp: "Revenir à l'application",
      backToDisblock: "Aller sur Disblock",
      allowedTitle: "Accès autorisé",
      deniedTitle: "Accès refusé",
      answered: "Revenez à l'application. Vous pouvez fermer cette page.",
      failed: "Disblock est injoignable, réessayez.",
    },
    accountBilling: {
      title: "Crédits et consommation",
      description:
        "Des crédits prépayés partagés par tous vos bots, et l'offre et les DCU de chaque bot ce mois-ci.",
      open: "Crédits et consommation",
      balanceTitle: "Crédits",
      balanceDescription: message.fr(
        "Utilisés seulement quand un bot dépasse ses DCU du mois : {runs} DCU pour {price}. Jamais facturés après coup.",
        "runs",
        "price",
      ),
      topUp: message.fr("Ajouter {amount}", "amount"),
      ledgerTitle: "Historique",
      ledgerEmpty: "Aucun crédit acheté ni utilisé pour l'instant.",
      ledgerTopUp: "Recharge",
      ledgerReferralReward: "Récompense parrainage",
      ledgerPromo: "Code promo",
      ledgerAdminAdjustment: "Ajustement de crédits",
      ledgerExecutions: message.fr("{runs} DCU pour {bot}", "runs", "bot"),
      deletedBot: "un bot supprimé",
      botsTitle: "Bots ce mois-ci",
      botsDescription: "DCU utilisés par rapport à l'offre de chaque bot, crédits compris.",
      botsEmpty: "Aucun bot pour l'instant.",
      botRuns: message.fr("{used} / {limit}", "used", "limit"),
      creditsSuccess:
        "Paiement reçu. Les crédits apparaissent dès que Stripe confirme le paiement.",
      creditsCancelled: "Recharge annulée : rien n'a été débité.",
    },
    settings: {
      applicationId: "ID d'application :",
      copied: "Copié",
      presenceTitle: "Présence du bot",
      presenceDescription:
        "Configurez le statut en ligne et l'activité affichés sur le profil Discord du bot.",
      statusLabel: "Statut",
      activityTypeLabel: "Type d'activité",
      activityTextLabel: "Texte de l'activité",
      activityPlaceholderNone: "Choisissez un type d'activité",
      activityPlaceholderExample: "ex. /help ou tickets serveur",
      presenceHint:
        "Appliqué en direct si le bot est connecté et conservé après chaque redémarrage.",
      presenceSaved: "Présence enregistrée",
      savePresence: "Enregistrer la présence",
      statuses: {
        online: "En ligne",
        idle: "Inactif",
        dnd: "Ne pas déranger",
        invisible: "Invisible",
      },
      activities: {
        none: "Aucune",
        playing: "Joue à",
        listening: "Écoute",
        watching: "Regarde",
        competing: "Participe à",
        custom: "Statut personnalisé",
      },
      tokenTitle: "Token du bot",
      tokenDescription:
        "Si vous réinitialisez votre token sur le portail développeur Discord, collez le nouveau ici sans perdre vos blocs ni vos variables.",
      discordBotPage: "Page Bot Discord",
      tokenPlaceholder: "Collez le nouveau token du bot…",
      showToken: "Afficher le token",
      hideToken: "Masquer le token",
      replaceToken: "Remplacer le token",
      tokenReplaced: "Token remplacé et vérifié auprès de Discord.",
      interactionsTitle: "Interactions HTTP",
      interactionsDescription:
        "Discord envoie les commandes slash, boutons, menus et modales à cette URL. Le bot ne peut pas y répondre tant que Discord ne l’a pas vérifiée.",
      interactionsEndpointLabel: "URL du point de terminaison Interactions",
      interactionsVerified: "Vérifiée par Discord",
      interactionsWaiting: "En attente de Discord",
      copyEndpoint: "Copier l’URL",
      interactionsStepOne: "Ouvrez la page General Information de cette application :",
      interactionsStepTwo:
        "Collez cette URL dans Interactions Endpoint URL puis enregistrez l’application.",
      interactionsStepThree:
        "Discord vérifie immédiatement l’URL ; revenez ici lorsque la vérification a réussi.",
      secretsTitle: "Secrets HTTP",
      secretsDescription:
        "Valeurs chiffrées pour les requêtes HTTP sortantes. Elles ne sont jamais réaffichées après l’enregistrement.",
      secretNameLabel: "Nom du secret",
      secretNamePlaceholder: "weather_api",
      secretValueLabel: "Valeur du secret",
      secretValuePlaceholder: "Collez une clé API ou un token…",
      saveSecret: "Enregistrer",
      deleteSecret: "Supprimer",
      secretsHint:
        "Utilisez {secret:nom} dans un en-tête HTTP, un corps texte ou l’authentification Bearer/Basic. Les secrets sont masqués dans les logs.",
      webhooksTitle: "Webhooks entrants",
      webhooksDescription:
        "Recevez des requêtes HTTP POST depuis des services externes et gérez vos secrets de signature HMAC-SHA256.",
      webhooksEmpty:
        "Ajoutez un déclencheur « quand le webhook … est reçu » dans l’éditeur de blocs puis enregistrez pour créer un point de terminaison.",
      webhookSecretConfigured: "Secret configuré",
      webhookSecretMissing: "Aucun secret",
      webhookSecretRequired: "Secret requis",
      webhookSecretPlaceholder: "Collez le secret du webhook…",
      webhookSaveSecret: "Enregistrer",
      webhookGenerateSecret: "Générer",
      webhookDeleteSecret: "Supprimer",
      webhookGeneratedNotice:
        "Copiez ce secret généré maintenant — il ne sera plus affiché ensuite.",
      webhookOrphanedBadge: "Absent du programme",
      openDeveloperPortal: "portail développeur Discord",
      serversTitle: "Serveurs",
      serversDescription:
        "Invitez le bot avec des permissions adaptées automatiquement aux blocs de votre programme.",
      includedPermissions: "Permissions incluses :",
      corePermissions: "Messages & rôles de base",
      intentsTitle: "Intents privilégiés",
      intentsDescription:
        "Certains déclencheurs nécessitent l'autorisation Discord correspondante.",
      refreshStatus: "Actualiser le statut",
      membersIntent: "Intent Membres du serveur",
      membersIntentDesc: "Requis pour arrivée, départ et mise à jour de membres.",
      messageIntent: "Intent Contenu des messages",
      messageIntentDesc: "Requis pour lecture et modification de messages.",
      openIntents: "Ouvrir les intents du bot",
      checking: "Vérification…",
      enabledOnDiscord: "Activé sur Discord",
      requiredByTriggers: "Requis par le programme",
      disabledNotUsed: "Désactivé (non requis)",
      removeTitle: "Supprimer le bot",
      removeDescription:
        "Disblock arrête l'hébergement et retire ses commandes slash de Discord. L'application reste sur le portail Discord.",
      remove: "Supprimer",
      removeConfirmDesc:
        "Disblock arrêtera l'hébergement de ce bot et supprimera ses commandes slash de Discord. L'application reste dans votre portail Discord.",
      cancel: "Annuler",
      removeBot: "Supprimer le bot",
    },
    editor: {
      blockEditorTitle: "Éditeur de blocs",
      history: "Historique",
      templates: "Modèles",
      save: "Enregistrer",
      findBlock: "Chercher un bloc",
      jump: "Aller à",
      outline: "Plan",
      embedBuilder: "Éditeur d'Embeds",
      importExport: "Importer / Exporter",
      docs: "Docs",
      valid: "Valide",
      preview: "Aperçu",
      simulate: "Simuler",
      json: "JSON",
      block: "Bloc",
      hideRightPanel: "Masquer le panneau",
      undo: "Annuler",
      undoTitle: "Annuler (⌘Z / Ctrl+Z)",
      redo: "Rétablir",
      redoTitle: "Rétablir (⌘⇧Z / Ctrl+Maj+Z)",
      findBlockTitle: "Chercher et insérer un bloc (⌘K / Ctrl+K)",
      helpers: "Bibliothèque",
      helpersTitle: "Ajouter à ce bot un sous-flux tout prêt, à utiliser et à modifier",
      jumpTitle: "Aller à un bloc de cet espace de travail (⌘J / Ctrl+J)",
      outlineTitle:
        "Parcourir déclencheurs, sous-flux, variables et cibles non reliées (⌘⇧O / Ctrl+Maj+O)",
      embedBuilderTitle: "Ouvrir l'éditeur visuel d'embeds et de messages enrichis",
      importExportTitle: "Importer ou exporter l'espace de travail en .disblock.json",
      docsTitle: "Parcourir la référence des blocs, les placeholders et le guide d'aide",
      issues: {
        count: message.fr(
          "{errors, plural, =0 {{warnings, plural, one {# avertissement} other {# avertissements}}} one {# erreur{warnings, plural, =0 {} one { · # avertissement} other { · # avertissements}}} other {# erreurs{warnings, plural, =0 {} one { · # avertissement} other { · # avertissements}}}}",
          "errors",
          "warnings",
        ),
        listLabel: "Problèmes de validation de l'éditeur",
        focus: "Afficher",
        unattachedTag: "Bloc détaché",
        unattachedMessage: "Ce bloc n'est relié à aucun déclencheur : il ne s'exécutera pas.",
        loopTag: "Boucle sans fin",
        endlessLoop:
          "Rien dans cette boucle ne change sa condition : si elle est vraie, l'exécution échoue après le dernier tour.",
        incompleteTag: "Bloc incomplet",
        typeTag: "Type de valeur",
        wrongType: message.fr(
          "Cet emplacement attend {wanted, select, String {un texte} Number {un nombre} Boolean {un vrai / faux} Array {une liste} other {un objet}}, mais le bloc qui s'y trouve donne {got, select, String {un texte} Number {un nombre} Boolean {un vrai / faux} Array {une liste} other {un objet}}.",
          "got",
          "wanted",
        ),
        invalidJson: message.fr("Ce texte n'est pas du JSON valide : {reason}", "reason"),
      },
      translations: {
        button: "Traductions",
        buttonTitle: "Traduire les commandes dans d'autres langues",
        title: "Traductions des commandes",
        description:
          "Chaque membre voit vos commandes dans la langue de son Discord, si vous les y traduisez.",
        mainLabel: "Langue principale",
        mainHint:
          "Celle des textes de vos blocs. Les membres dont vous ne traduisez pas la langue la lisent aussi.",
        chooseMain: "Choisir une langue…",
        setAside: message.fr(
          "{count, plural, =1 {# traduction en {language} est mise} other {# traductions en {language} sont mises}} de côté tant que c'est la langue principale.",
          "count",
          "language",
        ),
        languagesLabel: "Traductions",
        addLanguage: "Ajouter une langue…",
        missing: message.fr("{count} à traduire", "count"),
        complete: "complet",
        commandLabel: "Commande à traduire",
        allCommands: "Toutes les commandes",
        onlyMissing: "À traduire seulement",
        inputLabel: message.fr(
          "{role} « {original} » en {language}",
          "role",
          "original",
          "language",
        ),
        roles: {
          command: "Commande",
          group: "Groupe",
          subcommand: "Sous-commande",
          menu: "Entrée du menu",
          description: "Description",
          option: "Option",
          option_description: "Description",
          choice: "Choix",
        },
        menus: { user_menu: "Menu d'un membre", message_menu: "Menu d'un message" },
        preview: message.fr("Ce que lit un membre en {language}", "language"),
        noCommands: "Aucune commande à traduire. Ajoutez d'abord un bloc de commande.",
        noMain: "Choisissez d'abord la langue dans laquelle vos commandes sont écrites.",
        noLanguage: "Ajoutez maintenant une langue dans laquelle traduire vos commandes.",
        allTranslated: message.fr("Tout est traduit ici en {language}.", "language"),
        removeLanguage: message.fr("Retirer : {language}", "language"),
        confirmRemoval: message.fr(
          "Retirer cette langue ({language}) de toutes les commandes ? {count, plural, =1 {# traduction sera supprimée} other {# traductions seront supprimées}}. Annuler les fait revenir.",
          "language",
          "count",
        ),
        remove: "Retirer",
        keep: "Garder",
        tag: "Traduction",
        issue: message.fr(
          "« {original} » en {language} : {problem}",
          "original",
          "language",
          "problem",
        ),
        problems: {
          empty: "cette traduction est vide.",
          tooLong: message.fr("{max} caractères au plus ({length} actuellement).", "length", "max"),
          characters: "uniquement des lettres minuscules, des chiffres, - _ et '.",
          clash: "un autre nom voisin se lit pareil dans cette langue.",
          unknownLocale: "Discord ne traduit pas les commandes dans cette langue.",
          conflict: message.fr(
            "deux sous-commandes la traduisent différemment : « {first} » et « {second} ».",
            "first",
            "second",
          ),
        },
      },
      variables: {
        tag: "Variable",
        problems: {
          unknown: message.fr(
            "{suggestion, select, none {{token} n'est pas une variable : le texte s'affichera tel quel.} other {{token} n'est pas une variable. Vouliez-vous dire {suggestion} ?}}",
            "token",
            "suggestion",
          ),
          unavailable: message.fr(
            "{token} n'existe pas avec ce déclencheur : le texte s'affichera tel quel.",
            "token",
          ),
          needsBlock: message.fr(
            "{token} a besoin d'un bloc « {block} » avant celui-ci.",
            "token",
            "block",
          ),
          unknownOption: message.fr(
            "Cette commande n'a pas d'option « {name} » : la valeur sera vide.",
            "_token",
            "name",
          ),
          unknownField: message.fr(
            "Le formulaire n'a pas de champ avec l'ID « {name} » : la valeur sera vide.",
            "_token",
            "name",
          ),
          setLater: message.fr(
            "La variable « {name} » n'est pas encore définie ici : elle sera vide. Définissez-la avant ce bloc.",
            "_token",
            "name",
          ),
          neverSet: message.fr(
            "Aucun bloc ne définit la variable « {name} » à cette portée : elle sera vide.",
            "_token",
            "name",
          ),
          tooEarly: message.fr(
            "{token} n'est remplacé que dans les messages envoyés ensuite. Ici, il restera tel quel.",
            "token",
          ),
          fixedField: message.fr(
            "Ce champ n'accepte pas de variable : {token} restera tel quel.",
            "token",
          ),
          secret: message.fr("{token} n'est remplacé que dans les requêtes HTTP.", "token"),
        },
        types: {
          String: "texte",
          Number: "nombre",
          Boolean: "vrai / faux",
          Array: "liste",
          Object: "objet",
        },
        sometimes: "parfois vide",
        sometimesTitle:
          "Selon l'événement ou le chemin suivi, cette variable peut ne rien contenir.",
        insert: "Insérer une variable",
        insertHint: "ou tapez {",
        search: "Chercher une variable",
        noMatch: message.fr("Aucune variable disponible ici ne correspond à « {query} ».", "query"),
        none: "Aucune variable n'est disponible ici.",
        example: message.fr("ex. {value}", "value"),
        keys: "↑ ↓ choisir · Entrée insérer · Échap fermer",
        textLabel: "Texte",
        format: {
          label: "Mise en forme Discord",
          bold: "Gras",
          italic: "Italique",
          underline: "Souligné",
          strike: "Barré",
          spoiler: "Spoiler",
          code: "Code",
          codeBlock: "Bloc de code",
          quote: "Citation",
          list: "Liste",
          link: "Lien",
        },
        done: "Terminé",
        list: {
          button: "Variables",
          buttonTitle: "Parcourir toutes les variables",
          title: "Variables",
          description:
            "Tout ce qu'un texte peut afficher entre accolades. L'éditeur ne propose que celles qui sont disponibles là où vous écrivez.",
          all: "Toutes",
          copy: "Copier",
          copied: "Copié",
          copyToken: message.fr("Copier {token}", "token"),
        },
        picker: {
          search: {
            channel: "Nom ou ID du salon",
            role: "Nom ou ID du rôle",
            member: "Nom ou ID du membre",
          },
          fromBot: "Sur vos serveurs",
          noServer: "Invitez le bot sur un serveur pour choisir dans sa liste, ou collez un ID.",
          empty: {
            channel: "Le bot ne voit aucun salon sur vos serveurs.",
            role: "Vos serveurs n'ont aucun rôle à choisir.",
            member:
              "Pour lister les membres, activez l'intent Server Members. Un ID ou une variable fonctionne sans lui.",
          },
          noMatch: message.fr("Rien ne correspond à « {query} » sur vos serveurs.", "query"),
          more: message.fr("{count} de plus : précisez votre recherche.", "count"),
        },
      },
      fields: {
        colour: {
          label: "Couleur",
          presets: "Couleurs courantes",
          custom: "Autre couleur",
          clear: "Sans couleur",
        },
        emoji: {
          label: "Emoji",
          custom: "Tapez un nom pour chercher, ou collez un emoji de serveur (<:nom:ID>).",
          noMatch: message.fr(
            "Aucun emoji de cette liste ne correspond à « {query} ». Vous pouvez en coller un autre.",
            "query",
          ),
        },
        choices: {
          title: { channelTypes: "Types de salon", fileTypes: "Types de fichier" },
          hint: {
            channelTypes:
              "Les membres ne peuvent choisir que ces salons. Ne cochez rien pour tous les autoriser.",
            fileTypes:
              "Les membres ne peuvent envoyer que ces fichiers. Ne cochez rien pour tous les autoriser.",
          },
          custom: "Autre type : .psd, .svg…",
          add: "Ajouter",
          remove: message.fr("Retirer {value}", "value"),
          invalid: "Tapez une extension, par exemple .psd. Discord ne filtre pas par ce type MIME.",
          full: message.fr("Discord accepte {max} types au maximum.", "max"),
        },
      },
      status: {
        savedLive: "Enregistré et en ligne",
        savedTest: "Enregistré et en ligne en test",
        promote: "Promouvoir en production",
        checkingIntents: "Vérification des intents…",
        saving: "Enregistrement…",
        saveFailed: "Enregistrement impossible",
        intentsCheckFailed: "Vérification des intents impossible",
        previewFailed: "Impossible de générer l'aperçu.",
        servers: message.fr("{count, plural, one {# serveur} other {# serveurs}}", "count"),
        syncDiscord: "Synchroniser Discord",
        syncTitle: "Recharger les serveurs, salons et rôles Discord",
        costTitle:
          "Une estimation : les boucles et les conditions changent ce qu'une exécution utilise vraiment.",
      },
      missingIntents: {
        title: message.fr(
          "{count, plural, one {Intent Discord manquant} other {Intents Discord manquants}}",
          "count",
        ),
        open: "Ouvrir les intents Discord",
        recheck: "Revérifier",
        and: "et",
        enableBefore: message.fr("Activez {labels} dans ", "labels"),
        enableAfter: " avant d'enregistrer.",
      },
      draft: {
        title: "Un autre brouillon de ces blocs existe",
        body: "Il a été modifié séparément, sur un autre appareil ou avant le dernier enregistrement du bot. L'ouvrir remplace les blocs affichés.",
        discard: "L'ignorer",
        restore: "Ouvrir ce brouillon",
        status: {
          notLive: "Pas encore en ligne",
          notLiveTitle:
            "Votre bot garde sa dernière version enregistrée tant que vous ne cliquez pas sur Enregistrer.",
          saving: "Enregistrement du brouillon…",
          saved: "Brouillon enregistré, pas encore en ligne",
          local: "Brouillon enregistré sur cet appareil uniquement",
          localTitle:
            "Votre compte est injoignable. Le brouillon est en sécurité dans ce navigateur et sera envoyé dès que possible.",
        },
      },
      assistantChange: {
        title: "L'assistant de votre navigateur a modifié les blocs",
        description: (changed) =>
          `${changed}. Vérifiez-les : votre bot ne change que si vous enregistrez.`,
        undo: "Annuler",
        dismiss: "Compris",
      },
      openedVersion: {
        title: (version) => `La version ${version} a été enregistrée par l'API`,
        online:
          "Elle est en ligne. Ses blocs ont été créés à partir de son programme : rangez-les comme vous voulez, votre bot ne change que si vous enregistrez.",
        notOnline:
          "Ses blocs ont été créés à partir de son programme. Elle n'est pas encore en ligne : enregistrez pour l'y mettre.",
        incomplete: (parts) =>
          `Les blocs ne montrent pas tout ce qu'elle fait dans ${parts}. Les enregistrer retire ce qui manque.`,
        failure: (reason) =>
          `Elle n'a pas de blocs : ${reason}. Ceux ci-dessous viennent de la version précédente, et les enregistrer la remplace.`,
        dismiss: "Compris",
      },
      conflict: {
        title: (version) => `La version ${version} a été enregistrée pendant vos modifications`,
        body: "Vos blocs n'ont pas ses changements. Ouvrez-la pour les voir : vos blocs restent dans un brouillon que vous pourrez reprendre.",
        open: (version) => `Ouvrir la version ${version}`,
        replace: "La remplacer par la mienne",
      },
      panes: {
        label: "Volets de l'éditeur",
        blocks: "Blocs",
        inspector: "Aperçu et test",
      },
      canvas: {
        label: "Vue du canevas",
        zoomOut: "Dézoomer",
        zoomIn: "Zoomer",
        resetZoom: "Remettre le zoom à 100 %",
        fit: "Ajuster à l'écran",
        fitTitle: "Afficher tous les blocs",
        cleanUp: "Ranger les blocs",
        cleanUpTitle: "Réorganiser l'espace de travail",
        expandAll: "Déplier tous les déclencheurs",
        collapseAll: "Replier tous les déclencheurs",
        expandAllTitle: "Déplier tous les blocs de premier niveau",
        collapseAllTitle: "Replier tous les blocs de premier niveau",
        enableSnap: "Activer l'aimantation à la grille",
        disableSnap: "Désactiver l'aimantation à la grille",
        snapOnTitle: "Aimantation à la grille activée (cliquer pour basculer)",
        snapOffTitle: "Aimantation à la grille désactivée",
        shortcuts: "Raccourcis clavier",
        shortcutsTitle: "Raccourcis clavier (?)",
        inspector: "Inspecteur",
        inspectorTitle: "Afficher le panneau Aperçu, Simulateur et JSON",
      },
      extractSubflow: {
        title: "Extraire la chaîne en sous-flux",
        description:
          "Déplace ce bloc et tout ce qui est relié en dessous dans un sous-flux réutilisable.",
        nameLabel: "Nom du sous-flux",
        normalizedId: "ID normalisé :",
        cancel: "Annuler",
        submit: "Extraire le sous-flux",
      },
      outlineDialog: {
        title: "Plan de l'espace de travail",
        description:
          "Parcourez les déclencheurs, sous-flux réutilisables, variables et cibles de bouton, menu ou modal non reliées.",
        tabsLabel: "Sections du plan",
        handlersTab: message.fr("Déclencheurs et sous-flux ({count})", "count"),
        variablesTab: message.fr("Variables ({count})", "count"),
        orphansTab: message.fr("Cibles non reliées ({count})", "count"),
        triggers: message.fr("Déclencheurs ({count})", "count"),
        noTriggers:
          "Aucun déclencheur pour l'instant. Glissez un bloc depuis Déclencheurs ou appliquez un modèle.",
        disabled: "Désactivé",
        collapsed: "Replié",
        topLevelSteps: message.fr(
          "{count, plural, one {# étape} other {# étapes}} de premier niveau",
          "count",
        ),
        focus: "Afficher",
        subflows: message.fr("Sous-flux ({count})", "count"),
        noSubflows:
          "Aucun sous-flux pour l'instant. Ajoutez un bloc sous-flux depuis « Sous-flux et tâches » pour réutiliser des actions.",
        subflowStats: message.fr(
          "{steps, plural, one {# étape} other {# étapes}} · {callers, plural, one {# appel} other {# appels}}",
          "steps",
          "callers",
        ),
        noVariables:
          "Aucune variable d'exécution, de membre ou de serveur n'est utilisée dans cet espace pour l'instant.",
        variableStats: message.fr(
          "{writes, plural, one {# écriture} other {# écritures}} · {reads, plural, one {# lecture} other {# lectures}}",
          "writes",
          "reads",
        ),
        notReached: "Atteint par aucun déclencheur",
        usedBy: message.fr("Utilisé par {triggers}", "triggers"),
        noOrphans:
          "Chaque bouton, menu déroulant, modal et appel de sous-flux a un déclencheur correspondant.",
        source: "Source",
        orphanLabel: {
          missing_button_handler: "ID de bouton non relié",
          missing_select_handler: "ID de menu déroulant non relié",
          missing_modal_handler: "ID de modal non relié",
          missing_subflow_def: "Définition de sous-flux manquante",
        },
        orphanCreate: {
          missing_button_handler: "Créer le déclencheur de bouton",
          missing_select_handler: "Créer le déclencheur de menu",
          missing_modal_handler: "Créer le déclencheur de modal",
          missing_subflow_def: "Créer le sous-flux",
        },
      },
      inspector: {
        label: "Aperçu et débogage",
        tabsLabel: "Onglets de l'inspecteur",
        formatLabel: "Format de l'aperçu",
        sampleMessages: message.fr(
          "{count, plural, one {# message} other {# messages}} · valeurs d'exemple",
          "count",
        ),
        programSummary: message.fr(
          "{handlers, plural, one {# déclencheur} other {# déclencheurs}}{subflows, plural, =0 {} other { · # sous-flux}}",
          "handlers",
          "subflows",
        ),
        noProgram: "Aucun programme compilé",
        copied: "Copié",
        copyJson: "Copier le JSON",
        nothingCompiled: "Rien de compilé pour l'instant",
        nothingCompiledBody: "Complétez les blocs incomplets pour inspecter le programme compilé.",
        loadingSimulator: "Chargement du simulateur…",
        active: "Actif",
        disabled: "Désactivé",
        defaultDescription: "Ce bloc définit une partie du comportement de votre bot.",
        testTrigger: "Tester ce déclencheur",
        duplicate: "Dupliquer",
        enable: "Activer",
        disable: "Désactiver",
        capability: "Capacité Discord",
        resource: "Ressource",
        event: "Événement",
        endpoint: "Endpoint",
        intents: "Intents",
        permissions: "Permissions",
        data: "Données",
        limits: "Limites",
        privileged: "Intent privilégié à activer dans le portail Discord Developer.",
        noBlock: "Aucun bloc sélectionné",
        noBlockBody:
          "Sélectionnez un bloc sur le canevas pour l'inspecter et accéder aux actions rapides.",
      },
      discordPreview: {
        label: "Aperçu Discord",
        title: "Aperçu Discord en direct",
        subtitle: "Des valeurs d'exemple remplacent les placeholders dynamiques.",
        messages: message.fr("{count, plural, one {# message} other {# messages}}", "count"),
        when: message.fr("quand {trigger}", "trigger"),
        onlyYou: "Vous seul",
        locate: "Voir le bloc",
        locateTitle: "Aller au bloc source sur le canevas",
        incomplete: "Terminez le bloc relié incomplet pour actualiser l'aperçu.",
        empty:
          "Ajoutez un bloc de réponse, de message, de modal ou de message privé pour le voir ici.",
        staticFooter:
          "Aperçu statique : utilisez Simuler pour cliquer sur les boutons, menus et modals.",
        previewOnlyFooter: "Aperçu seul : les boutons, menus et modals ne sont pas interactifs.",
      },
      insights: {
        subflowTag: "Sous-flux",
        variableTag: "Variable",
        unreachableSubflow: message.fr(
          "Aucun déclencheur n'exécute le sous-flux « {name} ».",
          "name",
        ),
        calledOnlyByUnreachable: message.fr(
          "Le sous-flux « {name} » n'est appelé que par des sous-flux qu'aucun déclencheur n'exécute.",
          "name",
        ),
        variable: {
          local: "La variable d'exécution",
          bot: "La variable du bot",
          guild: "La variable de serveur",
          channel: "La variable de canal",
          member: "La variable de membre",
          user: "La variable d'utilisateur",
          message: "La variable de message",
          server: "La variable de serveur",
        },
        neverRead: message.fr(
          "{variable} « {name} » est écrite mais jamais lue.",
          "variable",
          "name",
        ),
        neverWritten: message.fr(
          "{variable} « {name} » est lue mais jamais écrite : elle reste vide.",
          "variable",
          "name",
        ),
      },
      rename: {
        action: "Renommer",
        menuItem: "Renommer la variable…",
        fieldLabel: message.fr("Nouveau nom de {name}", "name"),
        submit: "Renommer",
        cancel: "Annuler",
        invalid: "Lettres minuscules, chiffres et _, 32 caractères au plus.",
        unchanged: "Saisissez un autre nom.",
        taken: message.fr("« {name} » existe déjà dans cette portée.", "name"),
        done: message.fr(
          "« {from} » renommée en « {to} » dans {blocks, plural, =1 {# bloc} other {# blocs}}{placeholders, plural, =0 {.} =1 {, dont # placeholder.} other {, dont # placeholders.}}",
          "from",
          "to",
          "blocks",
          "placeholders",
        ),
      },
      search: {
        title: "Recherche",
        description:
          "Trouvez un bloc ou un snippet à insérer, un modèle, un placeholder ou un article d'aide, ou allez à un bloc de ce bot.",
        shortcut: "Chercher blocs, modèles, placeholders et docs (aussi /)",
        modeAll: "Tout",
        modeWorkspace: message.fr("Dans l'espace ({count})", "count"),
        modeSnippets: message.fr("Snippets ({count})", "count"),
        results: message.fr("{count, plural, =1 {# résultat} other {# résultats}}", "count"),
        inputLabelAll: "Chercher blocs, snippets, modèles, placeholders et docs",
        inputLabelSnippets: "Chercher des snippets",
        inputLabelWorkspace: "Chercher des blocs dans l'espace de travail",
        placeholderAll:
          "Que doit faire le bot ? « quand quelqu'un rejoint », « bannir », « cooldown »…",
        placeholderSnippets:
          "Chercher des snippets réutilisables (garde, embed, confirmation, XP)…",
        placeholderWorkspace: "Filtrer les déclencheurs ou blocs de ce bot…",
        categoryFilter: "Filtrer les blocs par catégorie",
        allCategories: "Tous",
        listAll: "Résultats de recherche",
        listSnippets: "Snippets",
        listWorkspace: "Blocs de l'espace de travail",
        emptyAll: "Rien ne correspond à cette recherche.",
        emptySnippets: "Aucun snippet ne correspond à cette recherche.",
        emptyWorkspace: "Aucun bloc de cet espace ne correspond à ce filtre.",
        groups: {
          block: "Blocs",
          snippet: "Snippets",
          template: "Modèles",
          placeholder: "Placeholders",
          doc: "Documentation",
        },
        insert: "Insérer",
        insertSnippet: "Insérer le snippet",
        jump: "Aller",
        openTemplate: "Ouvrir le modèle",
        copy: "Copier",
        copied: message.fr("{token} copié.", "token"),
        copyFailed: "Copie impossible : sélectionnez le placeholder et copiez-le à la main.",
        openDoc: "Ouvrir dans un nouvel onglet",
        disabled: "Désactivé",
        meaning: "Cherche aussi par le sens, en français et en anglais.",
        tip: "Astuce : sélectionnez d'abord un bloc pour y brancher les nouvelles actions, options, embeds ou boutons.",
        navigate: "naviguer",
        select: "choisir",
        close: "fermer",
      },
    },
    blockHelp: {
      docsLink: message.fr("Documentation de {label}", "label"),
      referenceTitle: "Référence des blocs",
      referenceText:
        "Tous les blocs par catégorie : ce qu'ils font, leur offre et leurs intents Discord.",
      troubleshootingTitle: "Dépannage",
      troubleshootingText:
        "Commandes qui n'apparaissent pas, déclencheurs qui ne se lancent jamais, permissions manquantes, tokens refusés.",
      helpCenterTitle: "Centre d'aide",
      helpCenterText:
        "Cherchez dans tous les guides : configuration, déclencheurs, variables, offres et limites.",
    },
    plans: {
      names: PLAN_NAMES,
      paidBadge: "Starter+",
      paidBlockHint:
        "Nécessite Starter, Pro, Ultra ou Max : les bots Free et Nano répondent uniquement aux interactions.",
      inspectorTitle: "Offre",
      inspectorPaid: "Starter, Pro, Ultra ou Max",
      inspectorEveryPlan: "Toutes les offres",
      inspectorLocked: message.fr(
        "Ce bot est en {plan} : il ne peut pas enregistrer ce bloc tant qu'il n'est pas passé à une offre supérieure.",
        "plan",
      ),
      upgradeBot: "Passer ce bot à une offre payante",
      blockDocs: "Doc du bloc",
      graceNotice: message.fr(
        "Ce bot est en Free, qui répond uniquement aux interactions. Ses événements gateway continuent jusqu'au {date} ; passez-le à une offre payante pour les garder ensuite.",
        "date",
      ),
      serverLimitNotice: message.fr(
        "Ce bot est sur {servers, number} serveurs et son offre en autorise {limit, number}. Il ignore les événements et répond aux commandes par un avertissement tant qu'il n'est pas passé à une offre supérieure ou n'a pas quitté de serveurs.",
        "servers",
        "limit",
      ),
      presenceLocked:
        "Les bots Free affichent « Made by Disblock » dans leur bio, et comme statut quand ils en ont un. Un statut et une activité personnalisés nécessitent Starter, Pro, Ultra ou Max.",
      watermarkNote:
        "Les bots Free ajoutent « Made with Disblock » à la fin de leurs embeds et de leurs mises en page.",
      removeWatermark: "Le retirer",
    },
    templates: {
      title: "Modèles prêts à l'emploi",
      description: "Partez d'un bot complet ou ajoutez des blocs sous vos déclencheurs existants.",
      listLabel: "Modèles disponibles",
      freeBadge: "Free",
      needsIntents: message.fr("Nécessite {intents}", "intents"),
      intentsDisabled: message.fr(
        "Désactivé sur Discord : activez {intents} dans le portail développeur Discord avant d'enregistrer.",
        "intents",
      ),
      intentsRequired: message.fr("Nécessite {intents} sur Discord.", "intents"),
      paidTitle: "Ce modèle nécessite Starter, Pro, Ultra ou Max",
      paidBody:
        "Il écoute les événements du serveur, et les bots Free et Nano ne répondent qu'aux interactions : commandes slash, boutons et menus.",
      useFreeVersion: message.fr("Utiliser la version Free : {name}", "name"),
      quickSetup: "Configuration rapide (facultative)",
      quickSetupHint:
        "Choisissez parmi les serveurs Discord de votre bot ou collez des identifiants : vous pourrez les modifier sur les blocs à tout moment.",
      pick: message.fr("Choisir {label}", "label"),
      chooseChannel: "Choisir un salon…",
      chooseRole: "Choisir un rôle…",
      replaceWarning:
        "Vos blocs actuels seront remplacés dans l'éditeur. Cliquez sur Confirmer le remplacement ou Annuler.",
      confirmReplace: "Confirmer le remplacement",
      cancel: "Annuler",
      replaceCurrent: "Remplacer les blocs actuels",
      addToWorkspace: "Ajouter à l'espace de travail",
      addBelowStarter: "Ajouter sous le bloc de départ",
      useTemplate: "Utiliser le modèle",
    },
    waitlist: {
      title: "Vous êtes sur la liste d'attente",
      body: message.fr(
        "L'hébergement Free est complet pour le moment. Vous êtes en position {position} dans la file : vos bots démarrent dès qu'une place se libère, et vous pouvez les construire et les tester d'ici là. Un bot avec une offre payante démarre tout de suite.",
        "position",
      ),
    },
    environments: {
      loadFailed: "Impossible de charger les environnements.",
      loadEnvironmentFailed: "Impossible de charger cet environnement.",
      deployFailed: "Impossible de déployer cette version.",
      rollbackFailed: "Impossible de revenir à ce déploiement.",
      promoteFailed: "Impossible de promouvoir le test en production.",
      configureFailed: "Impossible de configurer l'application de test.",
      name: message.fr(
        "{slug, select, production {Production} test {Test} other {{slug}}}",
        "slug",
      ),
      application: message.fr("Application {applicationId}", "applicationId"),
      liveVersion: "Version en ligne",
      notDeployed: "Non déployé",
      version: message.fr("Version {version}", "version"),
      prunedVersion: "Version supprimée",
      deployVersion: message.fr("Déployer la version {version}", "version"),
      noSavedVersion: "Aucune version enregistrée",
      promote: "Promouvoir en production",
      commandsEmpty: "Discord n'a encore signalé aucune commande pour cet environnement.",
      installationTitle: "Installation",
      installationIntro:
        "Où l'application Discord de cet environnement peut être ajoutée. Discord n'enregistre une commande que si l'application autorise son type d'installation.",
      installationLoading: "Lecture des réglages de l'application…",
      loadInstallationFailed: "Impossible de lire les réglages d'installation de l'application.",
      installationFailed: "Impossible de modifier les réglages d'installation.",
      guildInstallLabel: "Serveurs",
      guildInstallHint: "Les admins d'un serveur y ajoutent le bot.",
      userInstallLabel: "Utilisateurs",
      userInstallHint:
        "Chacun ajoute l'app à son compte et utilise ses commandes partout, même là où le bot n'est pas.",
      installationInUse: "Utilisé par la version en ligne",
      guildInstallMissing:
        "La version en ligne contient des commandes installées dans les serveurs, mais l'application ne l'autorise pas : activez-la pour que Discord les enregistre.",
      userInstallMissing:
        "La version en ligne contient des commandes installées par les utilisateurs, mais l'application ne l'autorise pas : activez-la pour que Discord les enregistre.",
      targetsTitle: "Serveurs par commande",
      targetsIntro:
        "Une commande est globale par défaut. Limitez-la à des serveurs choisis : Discord met à jour les commandes de serveur instantanément, et personne ne les voit ailleurs.",
      targetsEmpty: "Déployez une version pour choisir où ses commandes sont enregistrées.",
      targetsLoading: "Chargement des commandes…",
      targetModeLabel: message.fr("Où {name} est enregistrée", "name"),
      targetGlobal: "Globale",
      targetServers: "Serveurs",
      notTargetable:
        "Globale uniquement : elle fonctionne en DM ou pour les utilisateurs qui ont installé l'app, ce qu'une commande de serveur ne peut pas faire.",
      serversUnavailable: "Impossible de lister les serveurs du bot : saisissez leurs ID.",
      serverIdLabel: message.fr("ID de serveur pour {name}", "name"),
      serverIdPlaceholder: "ID du serveur",
      addServer: "Ajouter",
      removeServer: message.fr("Retirer {name}", "name"),
      invalidServerId: "Saisissez un ID de serveur Discord : 17 à 20 chiffres.",
      noServerSelected: message.fr(
        "Choisissez au moins un serveur pour {names}, ou gardez-la globale.",
        "names",
      ),
      targetsLimit: message.fr(
        "{count} serveurs utilisés sur {max} dans cet environnement.",
        "count",
        "max",
      ),
      saveTargets: "Enregistrer et synchroniser",
      targetsSaved: "Discord a enregistré les commandes aux endroits choisis.",
      targetsFailed: "Impossible d'enregistrer les commandes.",
      globalScope: "Globale",
      serverScope: message.fr("Serveur {guildId}", "guildId"),
      commandKind: message.fr(
        "{kind, select, chat_input {Commande slash} user {Menu utilisateur} message {Menu message} other {{kind}}}",
        "kind",
      ),
      historyTitle: "Historique des déploiements",
      historyEmpty: "Aucun déploiement enregistré.",
      outcome: message.fr(
        "{outcome, select, succeeded {Réussi} failed {Échoué} other {{outcome}}}",
        "outcome",
      ),
      setupNotice:
        "Utilisez une application Discord distincte. Ses commandes, sa présence et ses interactions restent isolées de la production. L'application de production ne peut pas être réutilisée ici.",
      tokenLabel: "Token du bot de l'application de test",
      tokenPlaceholder: "Collez le token du Discord Developer Portal",
      configure: "Configurer le test",
      pickerLabel: "Environnement",
      testDataNotice:
        "Le test garde ses propres exécutions, variables, secrets, tâches et webhooks : rien ici n'atteint la production.",
    },
    botPages: {
      copy: "Copier",
      copied: "Copié",
      refresh: "Actualiser",
      overview: {
        openEditor: "Ouvrir l'éditeur",
        programTitle: "Ce que fait votre bot",
        programDescription:
          "Chaque déclencheur auquel votre bot réagit. Cliquez-en un pour le tester dans le simulateur.",
        testInSimulator: "Tester dans le simulateur",
        emptyTitle: "Votre bot ne réagit encore à rien",
        emptyBody:
          "Ajoutez une commande slash, un déclencheur de message ou une tâche planifiée dans l'éditeur, ou partez d'un modèle prêt à l'emploi.",
        startFromTemplate: "Partir d'un modèle",
        triggerGroups: {
          commands: "Commandes",
          interactions: "Boutons, menus et formulaires",
          messages: "Messages et réactions",
          members: "Membres et vocal",
          server: "Serveur et modération",
          schedules: "Tâches planifiées",
        },
        subflows: "Flux réutilisables",
        openInSimulator: message.fr("Tester {trigger} dans le simulateur", "trigger"),
        recentTitle: "Dernières exécutions",
        viewAllActivity: "Toute l'activité",
        healthyRuns: message.fr(
          "{runs, plural, =1 {# exécution récente} other {# exécutions récentes}}, aucune erreur",
          "runs",
        ),
        failedRuns: message.fr(
          "{failed, plural, =1 {# erreur} other {# erreurs}} sur les {runs} dernières exécutions",
          "failed",
          "runs",
        ),
        checklistTitle: "Préparer votre bot",
        checklistProgress: message.fr("{done} sur {total}", "done", "total"),
        checkTrigger: "Lui donner quelque chose à faire",
        checkTriggerAction: "Ouvrir l'éditeur",
        checkEndpoint: "Connecter l'endpoint d'interactions",
        checkEndpointAction: "Configurer",
        checkIntents: "Activer les intents Discord nécessaires",
        checkIntentsAction: "Vérifier",
        checkServer: "L'ajouter à un serveur",
        checkServerAction: "Inviter",
        checkRunning: "Le démarrer",
        checkRunningAction: "Démarrer",
        usageTitle: "Ce mois-ci",
        runsThisMonth: "DCU",
        servers: "Serveurs",
        plan: "Offre",
        changePlan: "Changer d'offre",
        detailsTitle: "Détails",
        applicationId: "ID de l'application",
        addedOn: "Ajouté le",
      },
      activity: {
        title: "Activité",
        description:
          "Chaque exécution de vos déclencheurs, si elle a réussi, et pourquoi elle a échoué.",
        windowLabel: "Période",
        windowDays: message.fr("{days} jours", "days"),
        logTitle: "Journal des exécutions",
        logDescription: message.fr(
          "Les {count} dernières exécutions, les plus récentes d'abord. Ouvrez-en une pour voir son erreur ou la rejouer dans le simulateur.",
          "count",
        ),
        statusFilter: "Filtrer par résultat",
        triggerFilter: "Filtrer par déclencheur",
        dailyChart: message.fr("Exécutions par jour sur les {days} derniers jours", "days"),
        dayTooltip: message.fr(
          "{day} : {runs} exécutions, {failed} en échec",
          "day",
          "runs",
          "failed",
        ),
        peak: message.fr("Pic à {runs} par jour", "runs"),
      },
      deployments: {
        title: "Déploiements",
        description:
          "Chaque sauvegarde dans l'éditeur crée une version. Choisissez la version qui tourne dans chaque environnement, et revenez en arrière si quelque chose casse.",
        updated: message.fr("Mis à jour le {date}", "date"),
        upToDate: "Dernière version en ligne",
        rollBackTo: message.fr("Revenir à la version {version}", "version"),
        promoteHint: "Envoie en production ce qui tourne en test.",
        testTitle: "Test",
        testBody:
          "Essayez vos changements sur une seconde application Discord avant que vos membres ne les voient. Elle a besoin de son propre token de bot.",
        removeTest: "Retirer le bot de test",
        removeTestDescription:
          "Il passe hors ligne, ses commandes disparaissent de Discord et ses données sont supprimées : variables, secrets et historique. Les versions enregistrées et la production ne changent pas. Pour le retirer d'un serveur, expulsez-le dans Discord.",
        removeTestSaves:
          "Sans bot de test, chaque enregistrement dans l'éditeur part aussitôt en production.",
        removeTestFailed: "Impossible de retirer le bot de test.",
        detailsTitle: "Commandes et historique",
        registeredTitle: "Enregistrées sur Discord",
        registeredDescription: "Ce que Discord connaît pour cet environnement en ce moment.",
        historyDescription: "Les derniers déploiements de cet environnement.",
      },
      analytics: {
        title: "Statistiques",
        description: "L'utilisation de votre bot, sa rapidité et ce qui échoue.",
        tabsLabel: "Sections des statistiques",
        logs: "Journaux",
        traces: "Traces",
        monitoring: "Surveillance",
        lastDay: "24 heures",
        rangeKept: message.fr("Votre offre garde {days} jours d'historique.", "days"),
        loadFailed: "Impossible de charger ces chiffres.",
        compared: "Les variations se mesurent par rapport à la période précédente.",
        median: "Durée médiane",
        runsChart: "Exécutions dans le temps",
        durationChart: "Durée dans le temps",
        showTable: "Afficher en tableau",
        time: "Date",
        errorsTitle: "Erreurs les plus fréquentes",
        errorsEmpty: "Aucune erreur sur cette période.",
        lastSeen: message.fr("Vue pour la dernière fois : {date}", "date"),
        actionsTitle: "Actions les plus lentes",
        actionsDescription: "Durée P95 sur les dernières exécutions.",
        actionsEmpty:
          "La durée de chaque action apparaîtra ici après les prochaines exécutions du bot.",
        countersTitle: "Compteurs",
        countersDescription: "Totaux de vos blocs compteur depuis leur première utilisation.",
        logsDescription:
          "Ce que vos blocs de journal, de trace et de durée ont écrit, et chaque exécution échouée.",
        logsEmpty:
          "Rien dans le journal pour l'instant. Ajoutez un bloc de journal dans l'éditeur pour écrire ici.",
        logsSearch: "Rechercher dans le journal…",
        tracesDescription:
          "Ouvrez une exécution pour voir chaque action, sa durée et l'endroit de l'échec.",
        sortLabel: "Trier les exécutions",
        newest: "Récentes",
        slowest: "Lentes",
        noTrace:
          "Aucune action enregistrée : cette exécution n'en a fait aucune, ou elle est antérieure aux traces.",
        loadMore: "Afficher plus",
        status: "Statut",
        lastRun: "Dernière exécution",
        lastFailure: "Dernier échec",
        never: "Jamais",
        lastHour: "Dernière heure",
        runsAndFailed: message.fr("{runs} exécutions, {failed} en échec", "runs", "failed"),
        connections: "Connexions à la gateway Discord",
        lastEvent: "Dernier événement reçu",
        pendingTasks: "Tâches en attente",
        historyKept: "Historique conservé",
      },
      servers: {
        title: "Serveurs",
        description:
          "Tous les serveurs Discord où se trouve votre bot. Ouvrez-en un pour voir ses détails.",
        members: "Membres",
        online: "En ligne",
        administrator: "Administrateur",
        search: "Rechercher par nom ou ID",
        sortLabel: "Trier les serveurs",
        sortName: "Nom",
        partial: "Les totaux, la recherche et le tri ne portent que sur les serveurs déjà chargés.",
        loadMore: "Charger plus de serveurs",
        loadFailed: "Impossible de charger les serveurs.",
        empty: "Votre bot n'est encore dans aucun serveur.",
        noMatch: "Aucun serveur ne correspond à votre recherche.",
        owner: "Propriétaire",
        joined: "Bot ajouté le",
        created: "Créé le",
        language: "Langue principale",
        channels: "Salons",
        roles: "Rôles",
        boosts: "Boosts",
        boostsValue: message.fr("{count} (niveau {level})", "count", "level"),
        serverId: "ID du serveur",
        copyId: "Copier l'ID",
        openInDiscord: "Ouvrir dans Discord",
        runs: "Exécutions",
        nickname: "Pseudo",
        botRoles: "Rôles du bot",
        noRoles: "Aucun en dehors de @everyone",
        permissions: "Permissions du bot",
        missing: message.fr(
          "Il manque peut-être au bot des permissions dont il a besoin : {permissions}.",
          "permissions",
        ),
        activityTitle: message.fr(
          "Exécutions dans ce serveur sur les {days} derniers jours",
          "days",
        ),
        lastRun: "Dernière exécution",
        noRuns: "Aucune exécution enregistrée dans ce serveur pour l'instant.",
      },
      settings: {
        title: "Paramètres",
        description: "L'apparence de votre bot sur Discord, sa connexion, et ce à quoi il a accès.",
        tabsLabel: "Sections des paramètres",
        tabs: {
          general: "Général",
          discord: "Connexion Discord",
          integrations: "Secrets et webhooks entrants",
          webhooks: "Webhooks sortants",
        },
        identityTitle: "Application Discord",
        identityDescription:
          "L'application à laquelle ce bot appartient sur le Discord Developer Portal.",
        developerPortal: "Ouvrir dans le Developer Portal",
        dangerTitle: "Zone de danger",
        environmentHint: "Les secrets et webhooks sont séparés pour chaque environnement.",
      },
      billing: {
        title: "Offre et usage",
        description: "Ce que ce bot consomme ce mois-ci, et ce que comprend chaque offre.",
      },
    },
    tokenRejected: {
      status: "Token invalide",
      title: "Discord refuse le token de ce bot",
      body: "Il a été réinitialisé, ou le bot a été supprimé du Developer Portal. Tant que vous ne l'avez pas remplacé, le bot ne peut pas agir sur Discord et vos modifications ne sont pas mises en ligne.",
      action: "Remplacer le token",
      test: "Discord refuse le token de l'application de test. Collez son token actuel pour la remettre en service.",
      checklist: "Donner un token valide au bot",
    },
    suspension: {
      title: "Disblock a suspendu ce bot",
      rateLimit:
        "Il s'est exécuté plus de fois par minute que son offre ne le permet, plusieurs minutes d'affilée : il a été arrêté pour protéger le service. Corrigez la boucle dans ses blocs (un événement qui se déclenche lui-même, une tâche planifiée trop fréquente), puis relancez-le.",
      admin:
        "Disblock l'a arrêté. Contactez le support sur le serveur Discord de Disblock pour le faire relancer.",
      note: message.fr("Note de Disblock : {note}", "note"),
      resume: "Relancer le bot",
      tag: "Suspendu",
    },
  },
};
