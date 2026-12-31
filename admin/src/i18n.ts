import { createContext, useContext } from "react";
import type {
  AdminLocale,
  AdminSection,
  Plan,
  ProviderStatus,
  SortDirection,
  UserPlanFilter,
  UserStatusFilter,
} from "./types.ts";

export const ADMIN_LOCALES: readonly AdminLocale[] = ["en", "fr"];

const LOCALE_STORAGE_KEY = "disblock_admin_locale";

export function readStoredLocale(): AdminLocale {
  if (typeof window === "undefined") {
    return "en";
  }
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === "fr" || saved === "en") {
      return saved;
    }
  } catch {
    // Ignore storage access errors.
  }
  return "en";
}

export function persistLocale(locale: AdminLocale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage access errors.
  }
}

export interface AdminCopy {
  shell: {
    badge: string;
    refresh: string;
    languageGroup: string;
    themeGroup: string;
    themeNight: string;
    themeDay: string;
    tokenLabel: (username: string, label: string) => string;
    envLabels: Record<string, string>;
    navLabel: string;
    nav: Record<AdminSection, string>;
  };
  common: {
    close: string;
    cancel: string;
    confirm: string;
    save: string;
    saved: string;
    toggleDataTable: string;
    sortAnnounce: (column: string, dir: SortDirection) => string;
    ascending: string;
    descending: string;
    openConsole: string;
    copied: string;
    copy: string;
    search: string;
    noData: string;
    loading: string;
    previous: string;
    next: string;
    pageOf: (from: string, to: string, total: string) => string;
  };
  providerStatus: Record<ProviderStatus, string>;
  plans: Record<Plan, string>;
  admin: {
    title: string;
    description: string;
    kpiUsers: string;
    kpiBannedSuffix: (banned: string) => string;
    kpiRuns1h: string;
    kpiErrorsSuffix: (errors: string) => string;
    kpiMrr: string;
    kpiWaitlist: string;
    providersStripTitle: string;
    providersStripAction: string;
    settingsTitle: string;
    settingsDescription: string;
    signupsOpen: string;
    signupsOpenHint: string;
    maxFreeBots: string;
    maxFreeBotsHint: string;
    freePerMinute: string;
    paidPerMinute: string;
    perMinuteHint: string;
    suspendAfter: string;
    suspendAfterHint: string;
    save: string;
    saved: string;
    capacityTitle: string;
    activeFreeBots: (active: string, cap: string) => string;
    plansTitle: string;
    planColumn: string;
    botsColumn: string;
    enabledColumn: string;
    waitlistTitle: string;
    waiting: (count: string, since: string) => string;
    noneWaiting: string;
    admitCount: string;
    admit: string;
    admitted: (count: string) => string;
    suspendedTitle: string;
    noSuspended: string;
    busiestTitle: string;
    busiestDescription: string;
    noBusiest: string;
    botColumn: string;
    ownerColumn: string;
    runsColumn: string;
    stateColumn: string;
    actionsColumn: string;
    reasons: Record<"rate_limit" | "admin", string>;
    running: string;
    noteLabel: string;
    noteHint: string;
    suspend: string;
    resume: string;
    suspended: (bot: string) => string;
    resumed: (bot: string) => string;
    inspectOwner: string;
  };
  monitoring: {
    title: string;
    description: string;
    refreshLive: string;
    lastUpdated: (time: string) => string;
    providersTitle: string;
    providersDescription: string;
    latencyMs: (ms: string) => string;
    inspectDetails: string;
    serverTitle: string;
    databaseTitle: string;
    runtimeTitle: string;
    botsTitle: string;
    executionsTitle: string;
    topErrorsTitle: string;
    noErrors: string;
    tablesTitle: string;
    tableNameCol: string;
    tableRowsCol: string;
    tableSizeCol: string;
    releaseLabel: string;
    listenLabel: string;
    rssLabel: string;
    pingLabel: string;
    poolLabel: string;
    dbSizeLabel: string;
    cacheHitLabel: string;
    sessionsLabel: string;
    heldLabel: string;
    overLimitLabel: string;
    p50Label: string;
    p95Label: string;
    runs24hLabel: string;
    errors24hLabel: string;
    chartSummary: (runs: string, errors: string) => string;
    runsSeriesLabel: string;
    errorsSeriesLabel: string;
    errorBotCol: string;
    errorMsgCol: string;
    errorCountCol: string;
    errorLastCol: string;
  };
  marketing: {
    title: string;
    description: string;
    windowLabel: string;
    windowDays: (days: number) => string;
    kpiMrr: string;
    kpiArrHint: (arr: string) => string;
    kpiTopUpsPeriod: string;
    kpiAllTimeTopUps: (total: string) => string;
    kpiWallets: string;
    kpiSpentCredits: (spent: string) => string;
    kpiVisitors: (visitors: string, pageviews: string) => string;
    funnelTitle: string;
    funnelDescription: string;
    funnelStages: {
      signedUpAll: string;
      signedUpPeriod: string;
      admitted: string;
      createdBot: string;
      savedProgram: string;
      verifiedOnline: string;
      paying: string;
    };
    dailyChartTitle: string;
    dailyChartSummary: (signups: string, bots: string) => string;
    dailySignupsCol: string;
    dailyBotsCol: string;
    posthogTitle: string;
    posthogDescription: string;
    posthogUnconfigured: string;
    posthogTopPages: string;
    posthogReferrers: string;
    posthogEvents: string;
    attributionTitle: string;
    attributionEmpty: string;
    attrSourceCol: string;
    attrCampaignCol: string;
    attrUsersCol: string;
    attrAdmittedCol: string;
    attrBotsCol: string;
    attrPayingCol: string;
    attrMrrCol: string;
    templatesTitle: string;
    templatesEmpty: string;
    tplNameCol: string;
    tplBotsCol: string;
    tplVerifiedCol: string;
    tplPaidCol: string;
    campaignsTitle: string;
    campaignsDescription: string;
    newCampaign: string;
    createCampaignTitle: string;
    campaignSlug: string;
    campaignName: string;
    campaignChannel: string;
    campaignSource: string;
    campaignMedium: string;
    campaignUtmCampaign: string;
    campaignTargetPath: string;
    campaignPromoCode: string;
    campaignBonusCents: string;
    campaignBudgetCents: string;
    campaignDiscountPct: string;
    campaignNotes: string;
    copyLink: string;
    campaignActive: string;
    campaignPaused: string;
    toggleActive: string;
    campaignStatsCol: string;
    campaignBudgetCol: string;
    referralsTitle: string;
    referralsDescription: string;
    referralsSummary: (rewarded: string, pending: string, totalCents: string) => string;
    refReferrerCol: string;
    refReferredCol: string;
    refStatusCol: string;
    refRewardCol: string;
    refActionCol: string;
    approve: string;
    reject: string;
    rejectReasonLabel: string;
    capacityTitle: string;
    capacityDescription: string;
    monthlyInfraCents: string;
    freeBotCostCents: string;
    targetMarginPct: string;
    saveCapacity: string;
    recommendedCapLabel: string;
    netMarginLabel: string;
  };
  users: {
    title: string;
    description: string;
    searchPlaceholder: string;
    statusFilterLabel: string;
    planFilterLabel: string;
    statusOptions: Record<UserStatusFilter, string>;
    planOptions: Record<UserPlanFilter, string>;
    exportCsv: string;
    tableCaption: string;
    empty: string;
    cols: {
      username: string;
      status: string;
      plan: string;
      bots: string;
      executions: string;
      credits: string;
      source: string;
      created: string;
    };
    accountStates: {
      active: string;
      waitlisted: string;
      banned: string;
      admin: string;
    };
  };
  dossier: {
    backToUsers: string;
    titleFallback: string;
    discordIdLabel: string;
    createdLabel: string;
    waitlistPos: (pos: string) => string;
    exportJson: string;
    exportCsv: string;
    admitUser: string;
    banUser: string;
    unbanUser: string;
    adjustCredits: string;
    banReasonTitle: string;
    banReasonLabel: string;
    banReasonHint: string;
    changePlan: string;
    planModalTitle: (bot: string) => string;
    planModalHint: string;
    planLabel: string;
    planNoteLabel: string;
    planSetByAdmin: string;
    planSetBy: (admin: string, date: string, note: string) => string;
    planPaid: (plan: string) => string;
    planStillBilled: (plan: string) => string;
    planFollowSubscription: string;
    planChanged: (bot: string) => string;
    creditModalTitle: string;
    creditDeltaLabel: string;
    creditDeltaHint: string;
    creditNoteLabel: string;
    noteTitle: string;
    notePlaceholder: string;
    saveNote: string;
    noteSaved: string;
    attributionTitle: string;
    sessionsTitle: string;
    tokensTitle: string;
    walletTitle: string;
    ledgerTitle: string;
    botsTitle: string;
    executionsTitle: string;
    referralsTitle: string;
    auditTitle: string;
    noBots: string;
    noExecutions: string;
    noLedger: string;
    noReferrals: string;
    noAudit: string;
    noTokens: string;
    activeSessions: (count: string) => string;
    tokenActive: string;
    tokenRevoked: string;
    referredBy: (username: string) => string;
  };
  audit: {
    title: string;
    description: string;
    searchPlaceholder: string;
    actionFilterLabel: string;
    allActions: string;
    timeCol: string;
    adminCol: string;
    actionCol: string;
    targetCol: string;
    detailCol: string;
    empty: string;
  };
}

export const ADMIN_COPY: Record<AdminLocale, AdminCopy> = {
  en: {
    shell: {
      badge: "Private 6PN Admin",
      refresh: "Refresh",
      languageGroup: "Interface language",
      themeGroup: "Color theme",
      themeNight: "Night",
      themeDay: "Day",
      tokenLabel: (username, label) => `${username} · token “${label}”`,
      envLabels: {
        local: "Local",
        staging: "Staging",
        production: "Production",
      },
      navLabel: "Admin sections",
      nav: {
        overview: "Overview",
        monitoring: "Monitoring & Providers",
        marketing: "Marketing & Growth",
        users: "Users",
        audit: "Audit Log",
      },
    },
    common: {
      close: "Close",
      cancel: "Cancel",
      confirm: "Confirm",
      save: "Save",
      saved: "Saved.",
      toggleDataTable: "Data table",
      sortAnnounce: (col, dir) => `Sorted by ${col}, ${dir === "asc" ? "ascending" : "descending"}`,
      ascending: "ascending",
      descending: "descending",
      openConsole: "Open console",
      copied: "Copied",
      copy: "Copy",
      search: "Search",
      noData: "No data available.",
      loading: "Loading…",
      previous: "Previous",
      next: "Next",
      pageOf: (from, to, total) => `${from}–${to} of ${total}`,
    },
    providerStatus: {
      healthy: "Healthy",
      degraded: "Degraded",
      down: "Down",
      unconfigured: "Not configured",
    },
    plans: {
      free: "Free",
      nano: "Nano",
      starter: "Starter",
      pro: "Pro",
      ultra: "Ultra",
      max: "Max",
    },
    admin: {
      title: "Admin",
      description: "Cost guards for the Free plan. Changes apply at once, without a deploy.",
      kpiUsers: "Accounts",
      kpiBannedSuffix: (banned) => `${banned} banned`,
      kpiRuns1h: "Runs (last hour)",
      kpiErrorsSuffix: (errors) => `${errors} errors`,
      kpiMrr: "Estimated MRR",
      kpiWaitlist: "Waitlist queue",
      providersStripTitle: "External infrastructure & services",
      providersStripAction: "Open monitor",
      settingsTitle: "Cost guards",
      settingsDescription: "Every change is recorded in admin_audit under your user account.",
      signupsOpen: "Free sign-ups open",
      signupsOpenHint: "Closed: new accounts join the waiting list.",
      maxFreeBots: "Active Free bots",
      maxFreeBotsHint:
        "Cap across every account. When it is reached, new accounts join the waiting list.",
      freePerMinute: "Runs per minute, Free bot",
      paidPerMinute: "Runs per minute, paid bot",
      perMinuteHint: "Runs past the limit are refused for the rest of the minute.",
      suspendAfter: "Suspend after (minutes)",
      suspendAfterHint: "A bot over its limit this many minutes in a row is suspended.",
      save: "Save",
      saved: "Cost guards saved.",
      capacityTitle: "Free capacity",
      activeFreeBots: (active, cap) => `${active} of ${cap} active Free bots`,
      plansTitle: "Bots per plan",
      planColumn: "Plan",
      botsColumn: "Bots",
      enabledColumn: "Enabled",
      waitlistTitle: "Waiting list",
      waiting: (count, since) => `${count} accounts waiting, the oldest since ${since}.`,
      noneWaiting: "Nobody is waiting.",
      admitCount: "Accounts to let in",
      admit: "Let in",
      admitted: (count) => `${count} accounts let in.`,
      suspendedTitle: "Suspended bots",
      noSuspended: "No bot is suspended.",
      busiestTitle: "Busiest bots",
      busiestDescription: "Runs in the last hour. Suspend a bot to stop it at once.",
      noBusiest: "No bot ran in the last hour.",
      botColumn: "Bot",
      ownerColumn: "Owner",
      runsColumn: "Runs, last hour",
      stateColumn: "State",
      actionsColumn: "Action",
      reasons: { rate_limit: "Per-minute limit", admin: "By an admin" },
      running: "Running",
      noteLabel: "Note for the owner",
      noteHint: "Shown on the bot's dashboard when you suspend it.",
      suspend: "Suspend",
      resume: "Resume",
      suspended: (bot) => `${bot} is suspended.`,
      resumed: (bot) => `${bot} is resumed.`,
      inspectOwner: "Open user dossier",
    },
    monitoring: {
      title: "Monitoring & External Providers",
      description:
        "Unified view of Fly compute, Neon PostgreSQL, Cloudflare edge, Sentry, GitHub Actions, Stripe, PostHog and Discord Status.",
      refreshLive: "Refresh live APIs",
      lastUpdated: (time) => `Snapshot updated ${time}`,
      providersTitle: "External services status",
      providersDescription:
        "Fetched concurrently with a 60s PostgreSQL snapshot cache unless refreshed manually.",
      latencyMs: (ms) => `${ms} ms`,
      inspectDetails: "Raw details",
      serverTitle: "Server & Process",
      databaseTitle: "PostgreSQL Database",
      runtimeTitle: "Discord Gateway Runtime",
      botsTitle: "Bots fleet",
      executionsTitle: "Executions (24h)",
      topErrorsTitle: "Top errors (24h)",
      noErrors: "No execution errors recorded in the last 24 hours.",
      tablesTitle: "Top PostgreSQL tables",
      tableNameCol: "Table",
      tableRowsCol: "Est. rows",
      tableSizeCol: "Total size",
      releaseLabel: "Release",
      listenLabel: "Admin listener",
      rssLabel: "Process RSS",
      pingLabel: "DB ping",
      poolLabel: "Pool (idle / size)",
      dbSizeLabel: "Database size",
      cacheHitLabel: "Cache hit rate",
      sessionsLabel: "Gateway sessions",
      heldLabel: "Gateway held",
      overLimitLabel: "Over server limit",
      p50Label: "Latency p50",
      p95Label: "Latency p95",
      runs24hLabel: "Runs 24h",
      errors24hLabel: "Errors 24h",
      chartSummary: (runs, errors) => `${runs} total runs and ${errors} errors over the last 24h`,
      runsSeriesLabel: "Runs",
      errorsSeriesLabel: "Errors",
      errorBotCol: "Bot",
      errorMsgCol: "Error",
      errorCountCol: "Count",
      errorLastCol: "Last seen",
    },
    marketing: {
      title: "Marketing, Growth & Unit Economics",
      description:
        "Product funnel, PostHog EU analytics, attribution, promo campaigns, referrals (#33) and sustainable Free tier capacity.",
      windowLabel: "Analysis window",
      windowDays: (days) => `${days} days`,
      kpiMrr: "Estimated MRR",
      kpiArrHint: (arr) => `ARR ~ ${arr}`,
      kpiTopUpsPeriod: "Credit top-ups (period)",
      kpiAllTimeTopUps: (total) => `${total} all-time`,
      kpiWallets: "Outstanding wallets",
      kpiSpentCredits: (spent) => `${spent} spent in period`,
      kpiVisitors: (visitors, pageviews) => `${visitors} visitors · ${pageviews} pageviews`,
      funnelTitle: "Activation & monetization funnel",
      funnelDescription: "Cumulative progression across users signed up on Disblock.",
      funnelStages: {
        signedUpAll: "Signed up (total)",
        signedUpPeriod: "Signed up (period)",
        admitted: "Admitted",
        createdBot: "Created bot",
        savedProgram: "Saved program",
        verifiedOnline: "Verified or online",
        paying: "Paying customers",
      },
      dailyChartTitle: "Daily sign-ups & bot creations",
      dailyChartSummary: (signups, bots) => `${signups} sign-ups and ${bots} bots created`,
      dailySignupsCol: "Sign-ups",
      dailyBotsCol: "Bots created",
      posthogTitle: "PostHog EU Analytics (HogQL)",
      posthogDescription: "Server-queried product telemetry without third-party browser cookies.",
      posthogUnconfigured:
        "Configure POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID to query live HogQL insights.",
      posthogTopPages: "Top pages",
      posthogReferrers: "Top referrers",
      posthogEvents: "Key funnel events",
      attributionTitle: "Signup source & UTM attribution",
      attributionEmpty: "No attributed sign-ups recorded in this window.",
      attrSourceCol: "Source",
      attrCampaignCol: "Campaign",
      attrUsersCol: "Users",
      attrAdmittedCol: "Admitted",
      attrBotsCol: "Bots",
      attrPayingCol: "Paying",
      attrMrrCol: "Est. MRR",
      templatesTitle: "Template adoption",
      templatesEmpty: "No bots linked to a starter template yet.",
      tplNameCol: "Template",
      tplBotsCol: "Bots",
      tplVerifiedCol: "Online / verified",
      tplPaidCol: "Paid",
      campaignsTitle: "Campaigns & promo codes",
      campaignsDescription:
        "Generate tracked UTM links and redeemable prepaid bonus credit promo codes.",
      newCampaign: "New campaign",
      createCampaignTitle: "Create marketing campaign",
      campaignSlug: "Slug",
      campaignName: "Campaign name",
      campaignChannel: "Channel",
      campaignSource: "utm_source",
      campaignMedium: "utm_medium",
      campaignUtmCampaign: "utm_campaign",
      campaignTargetPath: "Landing path",
      campaignPromoCode: "Promo code (optional)",
      campaignBonusCents: "Bonus credits (cents)",
      campaignBudgetCents: "Budget (cents)",
      campaignDiscountPct: "Stripe % off (optional)",
      campaignNotes: "Notes",
      copyLink: "Copy link",
      campaignActive: "Active",
      campaignPaused: "Paused",
      toggleActive: "Toggle active",
      campaignStatsCol: "Signups / Paying / Promos",
      campaignBudgetCol: "Budget / Est. MRR",
      referralsTitle: "Referral program (#33)",
      referralsDescription:
        "€5 credit reward per friend who first subscribes to Pro, Ultra or Max, capped at 20 per UTC year.",
      referralsSummary: (rewarded, pending, totalCents) =>
        `${rewarded} rewarded · ${pending} pending · ${totalCents} distributed`,
      refReferrerCol: "Referrer",
      refReferredCol: "Referred",
      refStatusCol: "Status",
      refRewardCol: "Reward",
      refActionCol: "Review",
      approve: "Approve",
      reject: "Reject",
      rejectReasonLabel: "Rejection reason",
      capacityTitle: "Unit economics & sustainable Free cap",
      capacityDescription:
        "Model monthly fixed infrastructure + per-Free-bot marginal cost against your target gross margin.",
      monthlyInfraCents: "Monthly infra cost (cents)",
      freeBotCostCents: "Cost per Free bot / mo (cents)",
      targetMarginPct: "Target gross margin (%)",
      saveCapacity: "Save assumptions",
      recommendedCapLabel: "Recommended Free cap",
      netMarginLabel: "Estimated net monthly margin",
    },
    users: {
      title: "Users Directory & Dossiers",
      description:
        "Search Discord users, inspect complete account dossiers (“relevés”), export CSV/JSON, and manage access or credits.",
      searchPlaceholder: "Search username, Discord ID, UUID or bot…",
      statusFilterLabel: "Account status",
      planFilterLabel: "Highest plan",
      statusOptions: {
        all: "All statuses",
        active: "Active (admitted)",
        waitlisted: "Waitlisted",
        banned: "Banned",
        paying: "Paying customers",
        admins: "Has admin token",
      },
      planOptions: {
        all: "All plans",
        free: "Free only",
        nano: "Nano",
        starter: "Starter",
        pro: "Pro",
        ultra: "Ultra",
        max: "Max",
      },
      exportCsv: "Export CSV",
      tableCaption: "Filtered Disblock users directory",
      empty: "No accounts match the selected filters.",
      cols: {
        username: "User",
        status: "Status",
        plan: "Plan",
        bots: "Bots",
        executions: "Runs (30d)",
        credits: "Credits",
        source: "Attribution",
        created: "Joined",
      },
      accountStates: {
        active: "Active",
        waitlisted: "Waitlisted",
        banned: "Banned",
        admin: "Admin token",
      },
    },
    dossier: {
      backToUsers: "Back to directory",
      titleFallback: "User dossier",
      discordIdLabel: "Discord ID",
      createdLabel: "Joined",
      waitlistPos: (pos) => `Waitlist position #${pos}`,
      exportJson: "Export JSON",
      exportCsv: "Export CSV",
      admitUser: "Admit account",
      banUser: "Ban account",
      unbanUser: "Unban account",
      adjustCredits: "Adjust credits",
      banReasonTitle: "Ban user account",
      banReasonLabel: "Ban reason",
      banReasonHint:
        "Revokes all active sessions, disables and suspends all bots, and records an admin_audit entry.",
      changePlan: "Change plan",
      planModalTitle: (bot) => `Plan of ${bot}`,
      planModalHint:
        "Applies at once, without a payment, until you remove it. It replaces the plan of the subscription, up or down.",
      planLabel: "Plan",
      planNoteLabel: "Audit note (admins only)",
      planSetByAdmin: "Set by an admin",
      planSetBy: (admin, date, note) => `Set by ${admin} on ${date}: ${note}`,
      planPaid: (plan) => `Subscription: ${plan}`,
      planStillBilled: (plan) =>
        `This bot has a paid ${plan} subscription. It stays active and billed: cancel it in Stripe if it should stop.`,
      planFollowSubscription: "Remove this plan",
      planChanged: (bot) => `Plan of ${bot} changed.`,
      creditModalTitle: "Adjust prepaid credits",
      creditDeltaLabel: "Delta (euro cents, +/-)",
      creditDeltaHint:
        "Positive grants bonus credits; negative deducts (wallet cannot go below 0).",
      creditNoteLabel: "Audit note (shown in user ledger)",
      noteTitle: "Internal admin note",
      notePlaceholder: "Internal observations, support context, abuse warnings…",
      saveNote: "Save note",
      noteSaved: "Admin note saved.",
      attributionTitle: "Attribution & referral metadata",
      sessionsTitle: "Sessions & admin tokens",
      tokensTitle: "CLI Admin tokens",
      walletTitle: "Wallet & credit breakdown",
      ledgerTitle: "Credit ledger (latest 100)",
      botsTitle: "Owned bots",
      executionsTitle: "Recent executions",
      referralsTitle: "Referrals invited",
      auditTitle: "Admin audit history",
      noBots: "This account has no bots.",
      noExecutions: "No recent executions.",
      noLedger: "No credit ledger entries.",
      noReferrals: "No invited referrals.",
      noAudit: "No audit events targeting this user.",
      noTokens: "No admin CLI tokens issued.",
      activeSessions: (count) => `${count} active sessions`,
      tokenActive: "Active",
      tokenRevoked: "Revoked",
      referredBy: (username) => `Referred by ${username}`,
    },
    audit: {
      title: "Admin Audit Log",
      description: "Immutable log of administrative mutations from the private 6PN listener.",
      searchPlaceholder: "Search actor, target, action or JSON payload…",
      actionFilterLabel: "Action filter",
      allActions: "All actions",
      timeCol: "Time",
      adminCol: "Admin",
      actionCol: "Action",
      targetCol: "Target",
      detailCol: "Detail",
      empty: "No audit entries match your search.",
    },
  },
  fr: {
    shell: {
      badge: "Admin privé 6PN",
      refresh: "Actualiser",
      languageGroup: "Langue de l'interface",
      themeGroup: "Thème d'affichage",
      themeNight: "Nuit",
      themeDay: "Jour",
      tokenLabel: (username, label) => `${username} · token « ${label} »`,
      envLabels: {
        local: "Local",
        staging: "Staging",
        production: "Production",
      },
      navLabel: "Sections d'administration",
      nav: {
        overview: "Vue d'ensemble",
        monitoring: "Monitoring & Providers",
        marketing: "Marketing & Croissance",
        users: "Utilisateurs",
        audit: "Journal d'audit",
      },
    },
    common: {
      close: "Fermer",
      cancel: "Annuler",
      confirm: "Confirmer",
      save: "Enregistrer",
      saved: "Enregistré.",
      toggleDataTable: "Tableau de données",
      sortAnnounce: (col, dir) =>
        `Trié par ${col}, ordre ${dir === "asc" ? "croissant" : "décroissant"}`,
      ascending: "croissant",
      descending: "décroissant",
      openConsole: "Ouvrir la console",
      copied: "Copié",
      copy: "Copier",
      search: "Rechercher",
      noData: "Aucune donnée disponible.",
      loading: "Chargement…",
      previous: "Précédent",
      next: "Suivant",
      pageOf: (from, to, total) => `${from}–${to} sur ${total}`,
    },
    providerStatus: {
      healthy: "Opérationnel",
      degraded: "Dégradé",
      down: "Indisponible",
      unconfigured: "Non configuré",
    },
    plans: {
      free: "Free",
      nano: "Nano",
      starter: "Starter",
      pro: "Pro",
      ultra: "Ultra",
      max: "Max",
    },
    admin: {
      title: "Administration",
      description:
        "Garde-fous de coût de l'offre Free. Les changements s'appliquent immédiatement, sans déploiement.",
      kpiUsers: "Comptes",
      kpiBannedSuffix: (banned) => `${banned} bannis`,
      kpiRuns1h: "Exécutions (1 h)",
      kpiErrorsSuffix: (errors) => `${errors} erreurs`,
      kpiMrr: "MRR estimé",
      kpiWaitlist: "File d'attente",
      providersStripTitle: "Services externes & infrastructure",
      providersStripAction: "Ouvrir le moniteur",
      settingsTitle: "Garde-fous de coût",
      settingsDescription:
        "Chaque changement est enregistré dans admin_audit sous votre compte utilisateur.",
      signupsOpen: "Inscriptions Free ouvertes",
      signupsOpenHint: "Fermées : les nouveaux comptes rejoignent la liste d'attente.",
      maxFreeBots: "Bots Free actifs",
      maxFreeBotsHint:
        "Plafond pour tous les comptes. Une fois atteint, les nouveaux comptes rejoignent la liste d'attente.",
      freePerMinute: "Exécutions par minute, bot Free",
      paidPerMinute: "Exécutions par minute, bot payant",
      perMinuteHint: "Les exécutions au-delà sont refusées jusqu'à la fin de la minute.",
      suspendAfter: "Suspendre après (minutes)",
      suspendAfterHint: "Un bot au-delà de sa limite autant de minutes d'affilée est suspendu.",
      save: "Enregistrer",
      saved: "Garde-fous enregistrés.",
      capacityTitle: "Capacité Free",
      activeFreeBots: (active, cap) => `${active} bots Free actifs sur ${cap}`,
      plansTitle: "Bots par offre",
      planColumn: "Offre",
      botsColumn: "Bots",
      enabledColumn: "Activés",
      waitlistTitle: "Liste d'attente",
      waiting: (count, since) => `${count} comptes en attente, le plus ancien depuis le ${since}.`,
      noneWaiting: "Personne n'attend.",
      admitCount: "Comptes à faire entrer",
      admit: "Faire entrer",
      admitted: (count) => `${count} comptes entrés.`,
      suspendedTitle: "Bots suspendus",
      noSuspended: "Aucun bot n'est suspendu.",
      busiestTitle: "Bots les plus actifs",
      busiestDescription:
        "Exécutions de la dernière heure. Suspendez un bot pour l'arrêter immédiatement.",
      noBusiest: "Aucun bot ne s'est exécuté dans la dernière heure.",
      botColumn: "Bot",
      ownerColumn: "Propriétaire",
      runsColumn: "Exécutions, dernière heure",
      stateColumn: "État",
      actionsColumn: "Action",
      reasons: { rate_limit: "Limite par minute", admin: "Par un admin" },
      running: "Actif",
      noteLabel: "Note pour le propriétaire",
      noteHint: "Affichée sur le tableau de bord du bot quand vous le suspendez.",
      suspend: "Suspendre",
      resume: "Relancer",
      suspended: (bot) => `${bot} est suspendu.`,
      resumed: (bot) => `${bot} est relancé.`,
      inspectOwner: "Ouvrir le relevé utilisateur",
    },
    monitoring: {
      title: "Monitoring & Providers externes",
      description:
        "Vue agrégée de Fly, Neon PostgreSQL, Cloudflare, Sentry, GitHub Actions, Stripe, PostHog et Discord Status.",
      refreshLive: "Interroger les APIs en direct",
      lastUpdated: (time) => `Instantané mis à jour le ${time}`,
      providersTitle: "État des services externes",
      providersDescription:
        "Agrégation concurrente avec cache PostgreSQL de 60 s sauf actualisation manuelle.",
      latencyMs: (ms) => `${ms} ms`,
      inspectDetails: "Détails bruts",
      serverTitle: "Serveur & Processus",
      databaseTitle: "Base PostgreSQL",
      runtimeTitle: "Runtime Discord Gateway",
      botsTitle: "Parc de bots",
      executionsTitle: "Exécutions (24 h)",
      topErrorsTitle: "Principales erreurs (24 h)",
      noErrors: "Aucune erreur d'exécution sur les dernières 24 heures.",
      tablesTitle: "Tables PostgreSQL principales",
      tableNameCol: "Table",
      tableRowsCol: "Lignes est.",
      tableSizeCol: "Taille totale",
      releaseLabel: "Version",
      listenLabel: "Écoute admin",
      rssLabel: "Mémoire RSS",
      pingLabel: "Ping BDD",
      poolLabel: "Pool (libre / taille)",
      dbSizeLabel: "Taille base",
      cacheHitLabel: "Taux cache",
      sessionsLabel: "Sessions Gateway",
      heldLabel: "En pause",
      overLimitLabel: "Hors quota serveurs",
      p50Label: "Latence p50",
      p95Label: "Latence p95",
      runs24hLabel: "Exécutions 24 h",
      errors24hLabel: "Erreurs 24 h",
      chartSummary: (runs, errors) => `${runs} exécutions et ${errors} erreurs sur 24 h`,
      runsSeriesLabel: "Exécutions",
      errorsSeriesLabel: "Erreurs",
      errorBotCol: "Bot",
      errorMsgCol: "Erreur",
      errorCountCol: "Nombre",
      errorLastCol: "Dernière fois",
    },
    marketing: {
      title: "Marketing, Croissance & Unit Economics",
      description:
        "Entonnoir produit, PostHog EU, attribution, campagnes promo, parrainages (#33) et simulateur de capacité Free.",
      windowLabel: "Fenêtre d'analyse",
      windowDays: (days) => `${days} jours`,
      kpiMrr: "MRR estimé",
      kpiArrHint: (arr) => `ARR ~ ${arr}`,
      kpiTopUpsPeriod: "Recharges crédits (période)",
      kpiAllTimeTopUps: (total) => `${total} cumulés`,
      kpiWallets: "Portefeuilles en circulation",
      kpiSpentCredits: (spent) => `${spent} consommés sur la période`,
      kpiVisitors: (visitors, pageviews) => `${visitors} visiteurs · ${pageviews} pages vues`,
      funnelTitle: "Entonnoir d'activation & monétisation",
      funnelDescription: "Progression cumulée des comptes inscrits sur Disblock.",
      funnelStages: {
        signedUpAll: "Inscrits (total)",
        signedUpPeriod: "Inscrits (période)",
        admitted: "Admis",
        createdBot: "Bot créé",
        savedProgram: "Programme enregistré",
        verifiedOnline: "Vérifié ou en ligne",
        paying: "Clients payants",
      },
      dailyChartTitle: "Inscriptions & créations de bots par jour",
      dailyChartSummary: (signups, bots) => `${signups} inscriptions et ${bots} bots créés`,
      dailySignupsCol: "Inscriptions",
      dailyBotsCol: "Bots créés",
      posthogTitle: "Analytics PostHog EU (HogQL)",
      posthogDescription: "Mesure d'audience côté serveur sans cookies publicitaires tiers.",
      posthogUnconfigured:
        "Configurez POSTHOG_PERSONAL_API_KEY et POSTHOG_PROJECT_ID pour interroger HogQL.",
      posthogTopPages: "Pages les plus vues",
      posthogReferrers: "Principaux référents",
      posthogEvents: "Événements clés",
      attributionTitle: "Sources d'inscription & attribution UTM",
      attributionEmpty: "Aucune inscription attribuée sur cette fenêtre.",
      attrSourceCol: "Source",
      attrCampaignCol: "Campagne",
      attrUsersCol: "Utilisateurs",
      attrAdmittedCol: "Admis",
      attrBotsCol: "Bots",
      attrPayingCol: "Payants",
      attrMrrCol: "MRR est.",
      templatesTitle: "Adoption des modèles",
      templatesEmpty: "Aucun bot issu d'un modèle pour l'instant.",
      tplNameCol: "Modèle",
      tplBotsCol: "Bots",
      tplVerifiedCol: "Actifs / vérifiés",
      tplPaidCol: "Payants",
      campaignsTitle: "Campagnes & codes promo",
      campaignsDescription:
        "Générez des liens UTM suivis et des codes promo créditant un bonus prépayé.",
      newCampaign: "Nouvelle campagne",
      createCampaignTitle: "Créer une campagne marketing",
      campaignSlug: "Slug",
      campaignName: "Nom de la campagne",
      campaignChannel: "Canal",
      campaignSource: "utm_source",
      campaignMedium: "utm_medium",
      campaignUtmCampaign: "utm_campaign",
      campaignTargetPath: "Chemin cible",
      campaignPromoCode: "Code promo (optionnel)",
      campaignBonusCents: "Bonus crédits (centimes)",
      campaignBudgetCents: "Budget (centimes)",
      campaignDiscountPct: "Remise Stripe % (optionnel)",
      campaignNotes: "Notes",
      copyLink: "Copier le lien",
      campaignActive: "Active",
      campaignPaused: "En pause",
      toggleActive: "Basculer l'état",
      campaignStatsCol: "Inscrits / Payants / Promos",
      campaignBudgetCol: "Budget / MRR est.",
      referralsTitle: "Programme de parrainage (#33)",
      referralsDescription:
        "5 € de crédits offerts par filleul qui s'abonne à Pro, Ultra ou Max, plafonné à 20 par an (UTC).",
      referralsSummary: (rewarded, pending, totalCents) =>
        `${rewarded} récompensés · ${pending} en attente · ${totalCents} distribués`,
      refReferrerCol: "Parrain",
      refReferredCol: "Filleul",
      refStatusCol: "Statut",
      refRewardCol: "Récompense",
      refActionCol: "Décision",
      approve: "Approuver",
      reject: "Refuser",
      rejectReasonLabel: "Motif du refus",
      capacityTitle: "Unit economics & plafond Free soutenable",
      capacityDescription:
        "Simulez les coûts fixes mensuels + le coût marginal par bot Free selon votre marge brute cible.",
      monthlyInfraCents: "Coût infra mensuel (centimes)",
      freeBotCostCents: "Coût / bot Free / mois (centimes)",
      targetMarginPct: "Marge brute cible (%)",
      saveCapacity: "Enregistrer les hypothèses",
      recommendedCapLabel: "Plafond Free recommandé",
      netMarginLabel: "Marge nette mensuelle estimée",
    },
    users: {
      title: "Annuaire & Relevé des utilisateurs",
      description:
        "Recherchez des utilisateurs Discord, consultez leur relevé complet, exportez en CSV/JSON et gérez accès ou crédits.",
      searchPlaceholder: "Rechercher pseudo, ID Discord, UUID ou bot…",
      statusFilterLabel: "Statut du compte",
      planFilterLabel: "Offre maximale",
      statusOptions: {
        all: "Tous les statuts",
        active: "Actifs (admis)",
        waitlisted: "Liste d'attente",
        banned: "Bannis",
        paying: "Clients payants",
        admins: "Avec token admin",
      },
      planOptions: {
        all: "Toutes les offres",
        free: "Free uniquement",
        nano: "Nano",
        starter: "Starter",
        pro: "Pro",
        ultra: "Ultra",
        max: "Max",
      },
      exportCsv: "Exporter CSV",
      tableCaption: "Annuaire filtré des utilisateurs Disblock",
      empty: "Aucun compte ne correspond aux filtres.",
      cols: {
        username: "Utilisateur",
        status: "Statut",
        plan: "Offre",
        bots: "Bots",
        executions: "Exécutions (30 j)",
        credits: "Crédits",
        source: "Attribution",
        created: "Inscrit le",
      },
      accountStates: {
        active: "Actif",
        waitlisted: "En attente",
        banned: "Banni",
        admin: "Token admin",
      },
    },
    dossier: {
      backToUsers: "Retour à l'annuaire",
      titleFallback: "Relevé utilisateur",
      discordIdLabel: "ID Discord",
      createdLabel: "Inscrit le",
      waitlistPos: (pos) => `Position file d'attente n°${pos}`,
      exportJson: "Exporter JSON",
      exportCsv: "Exporter CSV",
      admitUser: "Admettre le compte",
      banUser: "Bannir le compte",
      unbanUser: "Débannir le compte",
      adjustCredits: "Ajuster les crédits",
      banReasonTitle: "Bannir le compte utilisateur",
      banReasonLabel: "Motif du bannissement",
      banReasonHint:
        "Révoque les sessions actives, arrête et suspend tous ses bots, et journalise dans admin_audit.",
      changePlan: "Changer l'offre",
      planModalTitle: (bot) => `Offre de ${bot}`,
      planModalHint:
        "S'applique tout de suite, sans paiement, jusqu'à ce que vous la retiriez. Elle remplace l'offre de l'abonnement, à la hausse ou à la baisse.",
      planLabel: "Offre",
      planNoteLabel: "Note d'audit (visible des admins seulement)",
      planSetByAdmin: "Fixée par un admin",
      planSetBy: (admin, date, note) => `Fixée par ${admin} le ${date} : ${note}`,
      planPaid: (plan) => `Abonnement : ${plan}`,
      planStillBilled: (plan) =>
        `Ce bot a un abonnement ${plan} payant. Il reste actif et facturé : résiliez-le dans Stripe s'il doit s'arrêter.`,
      planFollowSubscription: "Retirer cette offre",
      planChanged: (bot) => `Offre de ${bot} modifiée.`,
      creditModalTitle: "Ajuster les crédits prépayés",
      creditDeltaLabel: "Variation (centimes d'euro, +/-)",
      creditDeltaHint: "Positif ajoute des crédits ; négatif déduit (solde minimum 0).",
      creditNoteLabel: "Note d'audit (affichée au grand livre)",
      noteTitle: "Note interne admin",
      notePlaceholder: "Observations internes, contexte support, signalements…",
      saveNote: "Enregistrer la note",
      noteSaved: "Note interne enregistrée.",
      attributionTitle: "Attribution & métadonnées de parrainage",
      sessionsTitle: "Sessions & tokens admin",
      tokensTitle: "Tokens CLI admin",
      walletTitle: "Portefeuille & synthèse crédits",
      ledgerTitle: "Grand livre crédits (100 derniers)",
      botsTitle: "Bots du compte",
      executionsTitle: "Exécutions récentes",
      referralsTitle: "Filleuls parrainés",
      auditTitle: "Historique admin_audit",
      noBots: "Aucun bot sur ce compte.",
      noExecutions: "Aucune exécution récente.",
      noLedger: "Aucune écriture dans le grand livre.",
      noReferrals: "Aucun filleul enregistré.",
      noAudit: "Aucun événement d'audit pour ce compte.",
      noTokens: "Aucun token CLI émis.",
      activeSessions: (count) => `${count} sessions actives`,
      tokenActive: "Actif",
      tokenRevoked: "Révoqué",
      referredBy: (username) => `Parrainé par ${username}`,
    },
    audit: {
      title: "Journal d'audit admin",
      description:
        "Journal immuable des actions d'administration effectuées depuis l'écoute privée 6PN.",
      searchPlaceholder: "Rechercher acteur, cible, action ou payload JSON…",
      actionFilterLabel: "Filtrer par action",
      allActions: "Toutes les actions",
      timeCol: "Date",
      adminCol: "Admin",
      actionCol: "Action",
      targetCol: "Cible",
      detailCol: "Détail",
      empty: "Aucune entrée d'audit ne correspond à la recherche.",
    },
  },
};

export interface I18nContextValue {
  locale: AdminLocale;
  setLocale: (locale: AdminLocale) => void;
  copy: AdminCopy;
}

export const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  setLocale: () => {},
  copy: ADMIN_COPY.en,
});

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export type Say = (en: string, fr: string) => string;

const PICKERS: Readonly<Record<AdminLocale, Say>> = {
  en: (en) => en,
  fr: (_en, fr) => fr,
};

/** Picks a text in `locale` among the two written side by side; always the same function. */
export function sayIn(locale: AdminLocale): Say {
  return PICKERS[locale];
}

/** `sayIn` in the reader's language. */
export function useSay(): Say {
  return sayIn(useI18n().locale);
}
