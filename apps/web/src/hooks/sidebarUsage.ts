import {
  ProviderDriverKind,
  type EnvironmentId,
  type ServerProvider,
  type ServerProviderUsageWindow as UsageWindow,
  type UsageLimitSourceSnapshot,
} from "@t3tools/contracts";
import {
  collectHttpQuotaSources,
  collectLimitAccounts,
  type LimitAccount,
  type LimitPresentations,
  paceRemainingPercent,
  remainingPercent,
  resetCountdown,
} from "@t3tools/shared/usageLimits";

type HttpQuotaAccount = NonNullable<UsageLimitSourceSnapshot["quotaAccounts"]>[number];

export function windowReading(window: UsageWindow, now: number) {
  const resetting = resetCountdown(window, now)?.kind === "now";
  return {
    window,
    remaining: remainingPercent(window),
    resetting,
    pace:
      !resetting && Number.isFinite(window.windowDurationMins)
        ? paceRemainingPercent(window, now)
        : null,
  };
}

export type WindowReading = ReturnType<typeof windowReading>;

export interface SidebarLimitAccount extends LimitAccount {
  readonly iconUrl?: string | undefined;
}

const httpQuotaDriver = ProviderDriverKind.make("httpQuota");

function resolveQuotaProvider(
  quota: HttpQuotaAccount,
  source: UsageLimitSourceSnapshot,
  providers: readonly ServerProvider[],
) {
  if (quota.providerInstanceId) {
    return providers.find((provider) => provider.instanceId === quota.providerInstanceId);
  }
  const labels = new Set([quota.label, source.label].map((label) => label.trim().toLowerCase()));
  const matches = providers.filter((provider) =>
    labels.has(provider.displayName?.trim().toLowerCase() ?? ""),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function sidebarAccounts(presentations: LimitPresentations): readonly SidebarLimitAccount[] {
  const available = new Map<EnvironmentId, NonNullable<ReturnType<LimitPresentations["get"]>>>();
  const providers: ServerProvider[] = [];
  for (const [id, presentation] of presentations) {
    const config = presentation.serverConfig;
    if (!config) continue;
    providers.push(...config.providers);
    const availableProviders = config.providers.filter(
      (provider) =>
        provider.auth.status !== "unauthenticated" && !provider.usageLimits?.needsUsageAccess,
    );
    available.set(id, {
      ...presentation,
      serverConfig: { ...config, providers: availableProviders },
    });
  }
  const native = collectLimitAccounts(available).filter(
    (account) => account.limits.windows.length > 0,
  );
  const quota = collectHttpQuotaSources(available).flatMap((source) => {
    const seen = new Set<string>();
    return (source.quotaAccounts ?? []).flatMap((account): SidebarLimitAccount[] => {
      if (seen.has(account.id) || !account.windows.length) return [];
      seen.add(account.id);
      const provider = resolveQuotaProvider(account, source, providers);
      return [
        {
          key: `${source.key}:${account.id}`,
          driver: provider?.driver ?? httpQuotaDriver,
          displayName: account.label,
          email: undefined,
          plan: undefined,
          accentColor: provider?.accentColor,
          iconUrl: provider?.iconUrl,
          environments: [],
          sourceLabel:
            source.label.trim().toLowerCase() === account.label.trim().toLowerCase()
              ? null
              : source.label,
          redeem: null,
          // Keep the source's array identity so the refresh atom can preserve connection state.
          limits: { checkedAt: source.checkedAt, windows: account.windows },
        },
      ];
    });
  });
  return [...native, ...quota].sort((left, right) => {
    const leftLabel = left.displayName ?? left.driver;
    const rightLabel = right.displayName ?? right.driver;
    return (
      leftLabel.localeCompare(rightLabel) ||
      left.driver.localeCompare(right.driver) ||
      left.key.localeCompare(right.key)
    );
  });
}

export const USAGE_STALE_AFTER_MS = 10 * 60_000;

export function isStaleUsage(checkedAt: string, connected: boolean, now: number) {
  const checked = Date.parse(checkedAt);
  return !connected || !Number.isFinite(checked) || now - checked >= USAGE_STALE_AFTER_MS;
}
