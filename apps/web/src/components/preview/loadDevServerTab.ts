import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { DiscoveredLocalServer, ProjectScript, ScopedThreadRef } from "@t3tools/contracts";
import { isLoopbackHost } from "@t3tools/shared/preview";
import { parseUrl } from "@t3tools/shared/url";

import { resolveDiscoveredServerUrl } from "~/browser/browserTargetResolver";
import { rendersServerTabNatively } from "~/browser/previewRuntime";
import { previewRuntimeTabId } from "~/browser/previewRuntimeTabId";
import { recordVisitForThread } from "~/browserHistoryStore";
import {
  discoveredServersAtom,
  findScriptServer,
  useDevServerStore,
  waitingDevServerTab,
} from "~/lib/devServerScript";
import { isThreadServer } from "~/portDiscoveryState";
import {
  previewNavStatus,
  previewStateAtom,
  readThreadPreviewState,
  rememberPreviewUrl,
} from "~/previewStateStore";
import { selectSelectedRightPanelSurface, useRightPanelStore } from "~/rightPanelStore";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";

import { previewBridge } from "./previewBridge";

const START_TIMEOUT_MS = 5 * 60_000;
const FOLLOW_MS = 30_000;

/** Navigates a desktop tab and marks it as loading until the page answers. */
export async function navigateDesktopTab(runtimeTabId: string, url: string): Promise<void> {
  const { setLoadingUrl } = useDevServerStore.getState();
  setLoadingUrl(runtimeTabId, url);
  await previewBridge?.navigate(runtimeTabId, url).finally(() => {
    if (useDevServerStore.getState().loadingUrls[runtimeTabId] === url) {
      setLoadingUrl(runtimeTabId, undefined);
    }
  });
}

/** The tab the thread's browser shows now, or null while its tabs are still loading. */
function currentTabId(threadRef: ScopedThreadRef): string | null {
  const { sessions, activeTabId } = readThreadPreviewState(threadRef);
  const selected = selectSelectedRightPanelSurface(
    useRightPanelStore.getState().byThreadKey,
    threadRef,
  );
  const selectedId = selected?.kind === "preview" ? selected.resourceId : null;
  return [selectedId, activeTabId].find((id) => id !== null && sessions[id] !== undefined) ?? null;
}

/**
 * Loads the script's server in the tab once it is up, even while another chat is on screen. After
 * an app restart the thread's tabs get new ids, so an unknown tab means the one shown by then.
 */
export function loadDevServerTab(
  threadRef: ScopedThreadRef,
  script: Pick<ProjectScript, "id" | "previewUrl">,
  requestedTabId: string | null,
): void {
  const { waitInTab } = useDevServerStore.getState();
  const waiting = { scriptId: script.id, tabId: requestedTabId };
  waitInTab(threadRef, waiting);
  if (!previewBridge) return;

  let tabId: string | null = null;
  let loaded: DiscoveredLocalServer | null = null;
  let servers: ReadonlyArray<DiscoveredLocalServer> = [];
  let stopped = false;
  const releases: Array<() => void> = [];
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    for (const release of releases.splice(0)) release();
    // Lets the next click wait in this tab again.
    if (waitingDevServerTab(threadRef) === waiting) waitInTab(threadRef, undefined);
  };
  let timer = setTimeout(stop, START_TIMEOUT_MS);

  const update = () => {
    if (stopped) return;
    if (!loaded && waitingDevServerTab(threadRef) !== waiting) return stop();
    const preview = readThreadPreviewState(threadRef);
    if (tabId !== null && !preview.sessions[tabId]) return stop();
    tabId ??=
      requestedTabId !== null && preview.sessions[requestedTabId]
        ? requestedTabId
        : currentTabId(threadRef);
    const session = tabId === null ? undefined : preview.sessions[tabId];
    if (tabId === null || !session) return;
    // Tabs this app does not render itself are loaded by the panel that shows them.
    const primaryId = appAtomRegistry.get(primaryEnvironmentIdAtom);
    if (
      session.runtime === "server" &&
      !rendersServerTabNatively(threadRef.environmentId, primaryId, session)
    ) {
      return;
    }

    const { terminalIds } = useDevServerStore.getState();
    const server = findScriptServer({ servers, threadRef, script, terminalIds });
    if (!server || server.port === loaded?.port) return;
    const isPreviewPort = Number(parseUrl(script.previewUrl ?? "")?.port) === server.port;
    if (loaded && server.port > loaded.port && !isPreviewPort) return;

    const nav = previewNavStatus(session, preview.desktopByTabId[tabId] ?? null);
    const page = nav._tag === "Idle" ? null : parseUrl(nav.url);
    // An API often starts before the site, so the tab moves on unless it was navigated since.
    if (loaded && page && Number(page.port) !== loaded.port) return stop();
    if (!loaded) {
      waitInTab(threadRef, undefined);
      clearTimeout(timer);
      timer = setTimeout(stop, FOLLOW_MS);
    }
    loaded = server;
    if (page && !isLoopbackHost(page.hostname)) return stop();

    const url =
      page && Number(page.port) === server.port
        ? page.href
        : resolveDiscoveredServerUrl(threadRef.environmentId, server.url);
    rememberPreviewUrl(threadRef, url);
    recordVisitForThread(threadRef, server.url);
    const runtimeTabId = previewRuntimeTabId(threadRef, preview.serverEpoch, tabId);
    void navigateDesktopTab(runtimeTabId, url).catch(() => undefined);
  };
  releases.push(
    appAtomRegistry.subscribe(previewStateAtom(scopedThreadKey(threadRef)), update),
    appAtomRegistry.subscribe(
      discoveredServersAtom(threadRef),
      (result) => {
        if (result._tag !== "Success") return;
        servers = result.value.servers.filter((server) =>
          isThreadServer(server, threadRef.threadId),
        );
        update();
      },
      { immediate: true },
    ),
  );
  if (stopped) stop();
}
