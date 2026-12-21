import { useMediaQuery } from "../../hooks/useMediaQuery";
import { T, useGT, useMessages } from "gt-react";
import { usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { formatResetsIn } from "@t3tools/shared/usageLimitsCopy";
import type { SidebarLimitAccount, WindowReading } from "../../hooks/sidebarUsage";
import { useClientSettings } from "../../hooks/useSettings";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { RedactedSensitiveText } from "../settings/RedactedSensitiveText";
import { PopoverPopup, PopoverTitle } from "../ui/popover";
import { usePaceMark } from "./UsageLimits";

function UsageRow({ reading, color, now }: { reading: WindowReading; color: string; now: number }) {
  const gt = useGT();
  const m = useMessages();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const { remaining, window, resetting, pace } = reading;
  const displayed = usageLimitDisplayPercent(remaining, showUsed);
  const [ref, mark] = usePaceMark(pace === null ? null : usageLimitDisplayPercent(pace, showUsed));
  const countdown = resetting ? gt`Awaiting update` : formatResetsIn(window, now, m, "in");
  return (
    <div className="grid gap-1.5 tabular-nums">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="mr-auto font-medium">{window.label}</span>
        <span>
          {showUsed ? gt`${{ used: displayed }}% used` : gt`${{ remaining: displayed }}% left`}
        </span>
        {countdown && <span className="text-muted-foreground">{countdown}</span>}
      </div>
      <div ref={ref} aria-hidden className="relative h-1.5">
        <div className="h-full overflow-hidden rounded-full bg-foreground/10" style={mark?.gap}>
          <div
            className="h-full rounded-full motion-safe:transition-[width] motion-safe:duration-200"
            style={{ width: `${displayed}%`, backgroundColor: color }}
          />
        </div>
        {mark && (
          <span
            className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
            style={mark.tick}
          />
        )}
      </div>
    </div>
  );
}

interface AccountUsageProps {
  account: SidebarLimitAccount;
  provider: string;
  readings: readonly WindowReading[];
  color: string;
  stale: boolean;
}

function AccountUsage({
  account,
  provider,
  readings,
  color,
  now,
  stale,
}: AccountUsageProps & { now: number }) {
  const gt = useGT();
  const where = account.environments.map((entry) => entry.label).join(", ") || account.sourceLabel;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <ProviderInstanceIcon
          driverKind={account.driver}
          displayName={account.displayName ?? account.driver}
          accentColor={account.accentColor}
          acpRegistryIconUrl={account.iconUrl}
          showBadge={false}
          className="size-[18px]"
          iconClassName="size-[18px]"
        />
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <div className="truncate font-medium">
            {provider}
            {account.displayName &&
            account.displayName !== provider &&
            !account.displayName.includes("@")
              ? ` · ${account.displayName}`
              : null}
          </div>
          {where && <div className="truncate text-muted-foreground">{where}</div>}
        </div>
      </div>
      {account.email && (
        <RedactedSensitiveText
          value={account.email}
          ariaLabel={gt`Toggle account email visibility`}
          revealTooltip={gt`Click to reveal email`}
          hideTooltip={gt`Click to hide email`}
          className="w-fit max-w-full truncate"
        />
      )}
      {stale && (
        <span className="text-muted-foreground">
          <T>Last known usage. Data may be out of date.</T>
        </span>
      )}
      {readings.map((reading) => (
        <UsageRow key={reading.window.id} reading={reading} color={color} now={now} />
      ))}
    </div>
  );
}

export function ProviderUsagePopover({
  rows,
  now,
}: {
  rows: readonly AccountUsageProps[];
  now: number;
}) {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  return (
    <PopoverPopup
      side="top"
      align="start"
      sideOffset={8}
      padding="compact"
      width="md"
      initialFocus={false}
      finalFocus={false}
      style={reducedMotion ? { transition: "none" } : undefined}
    >
      <div className="flex flex-col gap-4 py-1 text-xs">
        <PopoverTitle>
          <T>Usage</T>
        </PopoverTitle>
        {rows.map((row) => (
          <AccountUsage key={row.account.key} {...row} now={now} />
        ))}
      </div>
    </PopoverPopup>
  );
}
