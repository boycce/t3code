import { useAtomValue } from "@effect/atom-react";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { useGT } from "gt-react";
import { ChartNoAxesColumnIcon } from "lucide-react";
import { useState } from "react";
import { isStaleUsage, windowReading, type SidebarAccount } from "../../hooks/sidebarUsage";
import { useNowMinute } from "../../hooks/useNowMinute";
import { sidebarAccountsAtom } from "../../hooks/useUsageLimitsRefresh";
import { providerClients } from "../settings/providerDriverMeta";
import { Popover, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton, SidebarMenuItem } from "../ui/sidebar";
import { ProviderUsagePopover } from "../usage/ProviderUsagePopover";
import { barColor } from "../usage/UsageLimits";

export function UsageItem({
  entries,
  now,
  onClick,
}: {
  entries: readonly (SidebarAccount & { connected: boolean })[];
  now: number;
  onClick: () => void;
}) {
  // Usage icon that shows each account's limits on hover.
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const label = gt`Usage`;
  const button = (
    <SidebarMenuButton aria-label={label} onClick={onClick} size="icon">
      <ChartNoAxesColumnIcon />
    </SidebarMenuButton>
  );
  if (!entries.length) {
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
        <ProviderUsagePopover
          now={now}
          rows={entries.map(({ account, session, weekly, connected, ...labels }) => ({
            ...labels,
            account,
            provider:
              providerClients.get(account.driver)?.label ?? account.displayName ?? account.driver,
            color: normalizeProviderAccentColor(account.accentColor) ?? barColor(account.driver),
            session: windowReading(session, now),
            weekly: windowReading(weekly, now),
            stale: isStaleUsage(account.limits.checkedAt, connected, now),
          }))}
        />
      </Popover>
    </SidebarMenuItem>
  );
}

export function SidebarUsageItem({ onClick }: { onClick: () => void }) {
  const entries = useAtomValue(sidebarAccountsAtom);
  const now = Date.parse(`${useNowMinute()}:00Z`);
  return <UsageItem entries={entries} now={now} onClick={onClick} />;
}
