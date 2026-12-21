import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ProjectScript, ScopedThreadRef } from "@t3tools/contracts";
import { useEffect, useEffectEvent } from "react";

import {
  findScriptServer,
  isDevServerScript,
  type RunDevScript,
  useDevServerStore,
  waitingDevServerTab,
} from "~/lib/devServerScript";
import { isThreadServer } from "~/portDiscoveryState";

import { type PreviewableServer, useDiscoveredLocalServers } from "./useDiscoveredLocalServers";

interface Props {
  readonly threadRef: ScopedThreadRef;
  readonly tabId: string | null;
  readonly scripts: ReadonlyArray<ProjectScript> | undefined;
  readonly visible: boolean;
  /** A tab the server renders; desktop tabs load by themselves. */
  readonly loadsInPanel: boolean;
  readonly onRunScript: RunDevScript | undefined;
  readonly onServerReady: (server: PreviewableServer) => void;
}

/** Restarts the thread's dev server when its browser is shown, and loads the tab once it is up. */
export function DevServerTab({
  threadRef,
  tabId,
  scripts,
  visible,
  loadsInPanel,
  onRunScript,
  onServerReady,
}: Props) {
  const threadKey = scopedThreadKey(threadRef);
  const lastRunScriptId = useDevServerStore((state) => state.lastRunScriptIds[threadKey]);
  const waitingTab = useDevServerStore((state) => state.waitingTabs[threadKey]);
  const devScripts = scripts?.filter(isDevServerScript) ?? [];
  const lastRunScript = devScripts.find((script) => script.id === lastRunScriptId);
  const waitingScript =
    loadsInPanel && waitingTab?.tabId === tabId
      ? devScripts.find((script) => script.id === waitingTab?.scriptId)
      : undefined;
  const canAutoStart = visible && lastRunScript !== undefined && onRunScript !== undefined;

  const autoStart = useEffectEvent(() => {
    if (lastRunScript) onRunScript?.(lastRunScript, { autoStart: true });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts the dev server process when the thread's browser comes into view
  useEffect(() => {
    if (canAutoStart) autoStart();
  }, [canAutoStart]);

  return waitingScript ? (
    <WaitingDevServer
      threadRef={threadRef}
      tabId={tabId}
      script={waitingScript}
      onServerReady={onServerReady}
    />
  ) : null;
}

function WaitingDevServer({
  threadRef,
  tabId,
  script,
  onServerReady,
}: Pick<Props, "threadRef" | "tabId" | "onServerReady"> & { readonly script: ProjectScript }) {
  const terminalIds = useDevServerStore((state) => state.terminalIds);
  const servers = useDiscoveredLocalServers({ environmentId: threadRef.environmentId }).filter(
    (server) => isThreadServer(server, threadRef.threadId),
  );
  const server = findScriptServer({ servers, threadRef, script, terminalIds });
  const readyUrl = server?.requestedUrl;
  const loadServer = useEffectEvent(() => {
    if (!server || waitingDevServerTab(threadRef)?.tabId !== tabId) return;
    useDevServerStore.getState().waitInTab(threadRef, undefined);
    onServerReady(server);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the tab when the server's port scan reports the started dev server
  useEffect(() => {
    if (readyUrl) loadServer();
  }, [readyUrl]);
  return null;
}
