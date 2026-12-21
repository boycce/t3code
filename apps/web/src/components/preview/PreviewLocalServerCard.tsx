import type { ScopedThreadRef } from "@t3tools/contracts";
import { msg, T, useGT, useMessages } from "gt-react";
import { SquareIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import type { MessageResolver } from "../../i18n/messages";
import { Button } from "../ui/button";
import { DiscoveryListRow } from "../ui/discovery-list";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";

import { PreviewFaviconIcon } from "./PreviewFaviconIcon";
import type { PreviewableServer } from "./useDiscoveredLocalServers";

interface Props {
  threadRef: ScopedThreadRef;
  server: PreviewableServer;
  onOpen: () => void;
  onStop?: (() => void) | undefined;
  stopping?: boolean;
  loading?: boolean;
}

export function PreviewLocalServerCard({
  threadRef,
  server,
  onOpen,
  onStop,
  stopping,
  loading,
}: Props) {
  const gt = useGT();
  const m = useMessages();
  const subtitle = describeServer(server, m);
  return (
    <div className="group/server relative">
      <DiscoveryListRow
        onClick={onOpen}
        icon={<PreviewFaviconIcon threadRef={threadRef} url={server.requestedUrl} />}
        title={subtitle}
        description={`${server.host}:${server.port}`}
        action={
          <span
            className={cn(
              "flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground",
              onStop &&
                "group-focus-within/server:opacity-0 group-hover/server:opacity-0 pointer-coarse:opacity-0",
              stopping && "opacity-0",
            )}
          >
            {loading ? (
              <>
                <Spinner aria-hidden size="xs" />
                <T context="local server status">Loading…</T>
              </>
            ) : (
              <>
                <span aria-hidden className="size-1.5 rounded-full bg-success" />
                <T context="local server status">Running</T>
              </>
            )}
          </span>
        }
      />
      {onStop ? (
        <div
          className={cn(
            "absolute top-1/2 right-3 -translate-y-1/2 opacity-0 group-focus-within/server:opacity-100 group-hover/server:opacity-100 pointer-coarse:opacity-100",
            stopping && "opacity-100",
          )}
        >
          <SharedTooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Stop localhost:${{ port: server.port }}`}
                disabled={stopping}
                onClick={onStop}
              />
            }
            label={<T>Stop server</T>}
            side="left"
          >
            {stopping ? (
              <Spinner aria-hidden size="xs" />
            ) : (
              <SquareIcon aria-hidden className="size-3 fill-current" />
            )}
          </SharedTooltipTrigger>
        </div>
      ) : null}
    </div>
  );
}

function describeServer(server: PreviewableServer, resolve: MessageResolver): string {
  if (server.processName) return server.processName;
  return resolve(msg({ context: "a local server is listening on a port" })`Listening`);
}
