import { T, Var } from "gt-react";
import type { ReactNode } from "react";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { parseUrl } from "@t3tools/shared/url";
import { ChevronDownIcon, Globe, History, RadioTower } from "lucide-react";

import type { BrowserHistoryEntry } from "~/browserHistoryStore";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import { isThreadServer } from "~/portDiscoveryState";
import { DiscoveryList } from "../ui/discovery-list";

import { PreviewLocalServerCard } from "./PreviewLocalServerCard";
import { PreviewRecentUrlCard } from "./PreviewRecentUrlCard";
import { useDiscoveredLocalServers, type PreviewableServer } from "./useDiscoveredLocalServers";
import { serverKey, useStopLocalServer } from "./useStopLocalServer";

interface Props {
  threadRef: ScopedThreadRef;
  environmentId: EnvironmentId;
  configuredUrls?: ReadonlyArray<string> | undefined;
  recentEntries: ReadonlyArray<BrowserHistoryEntry>;
  onRemoveRecent: (url: string) => void;
  onOpenUrl: (url: string) => void;
}

export function PreviewEmptyState({
  threadRef,
  environmentId,
  configuredUrls,
  recentEntries,
  onRemoveRecent,
  onOpenUrl,
}: Props) {
  const servers = useDiscoveredLocalServers({
    environmentId,
    configuredUrls,
  });
  const threadServers = servers.filter((server) => isThreadServer(server, threadRef.threadId));
  const otherServers = servers.filter((server) => !isThreadServer(server, threadRef.threadId));
  const { canStop, stop, stoppingKey } = useStopLocalServer(environmentId);
  const serverList = (listed: ReadonlyArray<PreviewableServer>, stoppable: boolean) => (
    <DiscoveryList>
      {listed.map((server) => (
        <PreviewLocalServerCard
          key={`${server.host}:${server.port}`}
          threadRef={threadRef}
          server={server}
          onOpen={() => onOpenUrl(server.requestedUrl)}
          onStop={stoppable && canStop(server) ? () => void stop(server) : undefined}
          stopping={stoppingKey === serverKey(server)}
        />
      ))}
    </DiscoveryList>
  );
  const recents: BrowserHistoryEntry[] = [];
  for (const entry of recentEntries) {
    if (parseUrl(entry.url) !== null) recents.push(entry);
    if (recents.length === 8) break;
  }

  if (servers.length === 0 && recents.length === 0) {
    return (
      <Empty>
        <EmptyMedia variant="icon">
          <Globe className="size-4.5 text-muted-foreground" />
        </EmptyMedia>
        <EmptyTitle>
          <T>No preview yet</T>
        </EmptyTitle>
        <EmptyDescription>
          <T>
            Type a URL above, or run a dev script. Local servers this thread starts will show up
            here automatically.
          </T>
        </EmptyDescription>
      </Empty>
    );
  }

  return (
    <div className="scrollbar-gutter-both flex h-full min-h-0 overflow-y-auto px-5 py-8">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <RadioTower className="size-4 shrink-0" />
            <h2 className="font-medium">
              <T>This chat's server</T>
            </h2>
          </div>
          {threadServers.length > 0 ? (
            serverList(threadServers, true)
          ) : (
            <p className="px-1 text-xs text-muted-foreground">
              <T>Not running</T>
            </p>
          )}
        </div>
        {recents.length > 0 ? (
          <CollapsedSection
            icon={<History className="size-4 shrink-0" />}
            title={
              <T>
                Recently used (<Var>{recents.length}</Var>)
              </T>
            }
          >
            <DiscoveryList>
              {recents.map((entry) => (
                <PreviewRecentUrlCard
                  key={entry.url}
                  threadRef={threadRef}
                  entry={entry}
                  onOpen={() => onOpenUrl(entry.url)}
                  onRemove={() => onRemoveRecent(entry.url)}
                />
              ))}
            </DiscoveryList>
          </CollapsedSection>
        ) : null}
        {otherServers.length > 0 ? (
          <CollapsedSection
            icon={<RadioTower className="size-4 shrink-0" />}
            title={
              <T>
                Other local servers (<Var>{otherServers.length}</Var>)
              </T>
            }
          >
            {serverList(otherServers, false)}
          </CollapsedSection>
        ) : null}
      </div>
    </div>
  );
}

function CollapsedSection(props: {
  readonly icon: ReactNode;
  readonly title: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex w-full items-center gap-2 text-left text-sm font-medium text-muted-foreground hover:text-foreground">
        {props.icon}
        {props.title}
        <ChevronDownIcon
          className="size-4 shrink-0 -rotate-90 transition-transform group-data-panel-open:rotate-0 motion-reduce:transition-none"
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="pt-3">{props.children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
