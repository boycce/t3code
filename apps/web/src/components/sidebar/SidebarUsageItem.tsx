import { useAtomValue } from "@effect/atom-react";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { useGT } from "gt-react";
import { ChartNoAxesColumnIcon } from "lucide-react";
import { useId, useState } from "react";
import { isStaleUsage, windowReading, type SidebarLimitAccount } from "../../hooks/sidebarUsage";
import { useNowMinute } from "../../hooks/useNowMinute";
import { sidebarAccountsAtom } from "../../hooks/useUsageLimitsRefresh";
import { providerClients } from "../settings/providerDriverMeta";
import { Popover, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton, SidebarMenuItem } from "../ui/sidebar";
import { ProviderUsagePopover } from "../usage/ProviderUsagePopover";
import { barColor } from "../usage/UsageLimits";
import { PROVIDER_PRESENTATION } from "../usage/usageProviders";

function UsageIcon({ remaining }: { remaining: number }) {
  // Chart icon that is orange when nothing is used and empties from the top.
  const id = useId();
  const used = `${100 - remaining}%`;
  return (
    <ChartNoAxesColumnIcon stroke={`url(#${id})`}>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={2} y2={22}>
        <stop offset={used} stopColor="currentColor" />
        <stop offset={used} stopColor={PROVIDER_PRESENTATION.claude.color} />
      </linearGradient>
    </ChartNoAxesColumnIcon>
  );
}

export function UsageItem({
  entries,
  now,
  onClick,
}: {
  entries: readonly { account: SidebarLimitAccount; connected: boolean }[];
  now: number;
  onClick: () => void;
}) {
  // Usage icon that shows each account's limits on hover.
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const label = gt`Usage`;
  const rows = entries.map(({ account, connected }) => ({
    account,
    provider: providerClients.get(account.driver)?.label ?? account.displayName ?? account.driver,
    color: normalizeProviderAccentColor(account.accentColor) ?? barColor(account.driver),
    readings: account.limits.windows.map((window) => windowReading(window, now)),
    stale: isStaleUsage(account.limits.checkedAt, connected, now),
  }));
  // The icon follows the limit closest to running out.
  const lowest = Math.min(
    100,
    ...rows.flatMap((row) =>
      row.readings.flatMap((reading) => (reading.resetting ? [] : reading.remaining)),
    ),
  );
  const button = (
    <SidebarMenuButton aria-label={label} onClick={onClick} size="icon">
      {rows.length ? <UsageIcon remaining={lowest} /> : <ChartNoAxesColumnIcon />}
    </SidebarMenuButton>
  );
  if (!rows.length) {
    return (
      <SidebarMenuItem className="shrink-0">
        <SharedTooltipTrigger render={button} label={label} />
      </SidebarMenuItem>
    );
  }
  return (
    <SidebarMenuItem className="shrink-0">
      <Popover
        open={open}
        onOpenChange={(next, details) => {
          // A press opens the usage page instead.
          if (details.reason === "trigger-press") details.cancel();
          else setOpen(next);
        }}
      >
        <PopoverTrigger
          openOnHover
          delay={100}
          closeDelay={120}
          render={button}
          onFocus={(event) => {
            if (event.currentTarget.matches(":focus-visible")) setOpen(true);
          }}
        />
        <ProviderUsagePopover now={now} rows={rows} />
      </Popover>
    </SidebarMenuItem>
  );
}

export function SidebarUsageItem({ onClick }: { onClick: () => void }) {
  const entries = useAtomValue(sidebarAccountsAtom);
  const now = Date.parse(`${useNowMinute()}:00Z`);
  return <UsageItem entries={entries} now={now} onClick={onClick} />;
}
