import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { selectRunningSubprocessTerminalIds } from "@t3tools/client-runtime/state/terminal";
import type { DiscoveredLocalServer, ProjectScript, ScopedThreadRef } from "@t3tools/contracts";
import type { Atom } from "effect/reactivity";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { isThreadServer } from "../portDiscoveryState";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { previewEnvironment } from "../state/preview";
import { knownTerminalSessionsAtom } from "../state/terminalSessions";

const READ_TIMEOUT_MS = 5_000;
const START_SETTLE_MS = 5_000;
const MAX_REMEMBERED_THREADS = 200;

export type RunDevScript = (
  script: ProjectScript,
  options?: { readonly autoStart?: boolean },
) => void;

interface WaitingTab {
  readonly scriptId: string;
  /** Null when the thread's tabs were not known yet. */
  readonly tabId: string | null;
}

interface DevServerState {
  readonly startingKeys: ReadonlyArray<string>;
  /** The terminal each script last ran in, by script key. */
  readonly terminalIds: Readonly<Record<string, string>>;
  /** The blank tab that loads the thread's dev server once it is up, by thread key. */
  readonly waitingTabs: Readonly<Record<string, WaitingTab | undefined>>;
  readonly waitInTab: (threadRef: ScopedThreadRef, tab: WaitingTab | undefined) => void;
  /** The address each blank desktop tab is still waiting on, by runtime tab id. */
  readonly loadingUrls: Readonly<Record<string, string | undefined>>;
  readonly setLoadingUrl: (runtimeTabId: string, url: string | undefined) => void;
  /** The dev script that last ran in each thread, by thread key. Kept across reloads. */
  readonly lastRunScriptIds: Readonly<Record<string, string>>;
  readonly rememberRun: (threadRef: ScopedThreadRef, scriptId: string) => void;
  readonly forgetRun: (threadRef: ScopedThreadRef) => void;
}

export const useDevServerStore = create<DevServerState>()(
  persist(
    (set) => ({
      startingKeys: [],
      terminalIds: {},
      waitingTabs: {},
      loadingUrls: {},
      setLoadingUrl: (runtimeTabId, url) =>
        set((state) => ({ loadingUrls: { ...state.loadingUrls, [runtimeTabId]: url } })),
      lastRunScriptIds: {},
      waitInTab: (threadRef, tab) =>
        set((state) => ({
          waitingTabs: { ...state.waitingTabs, [scopedThreadKey(threadRef)]: tab },
        })),
      rememberRun: (threadRef, scriptId) =>
        set((state) => {
          const key = scopedThreadKey(threadRef);
          const { [key]: _previous, ...others } = state.lastRunScriptIds;
          const kept = Object.entries(others).slice(1 - MAX_REMEMBERED_THREADS);
          return { lastRunScriptIds: { ...Object.fromEntries(kept), [key]: scriptId } };
        }),
      forgetRun: (threadRef) =>
        set((state) => {
          const { [scopedThreadKey(threadRef)]: _forgotten, ...others } = state.lastRunScriptIds;
          return { lastRunScriptIds: others };
        }),
    }),
    {
      name: "t3code:dev-servers",
      partialize: ({ lastRunScriptIds }) => ({ lastRunScriptIds }),
    },
  ),
);

export const discoveredServersAtom = (threadRef: ScopedThreadRef) =>
  previewEnvironment.discoveredServers({ environmentId: threadRef.environmentId, input: {} });

export const devScriptKey = (threadRef: ScopedThreadRef, scriptId: string) =>
  `${scopedThreadKey(threadRef)}:${scriptId}`;

export function isDevServerScript(
  script: Pick<
    ProjectScript,
    "name" | "command" | "previewUrl" | "stopOnSettle" | "runOnWorktreeCreate" | "runOnSettle"
  >,
): boolean {
  // Long running scripts have no flag of their own, so the name and command are checked too.
  if (script.runOnWorktreeCreate || script.runOnSettle) return false;
  return (
    script.stopOnSettle === true ||
    script.previewUrl !== undefined ||
    /\bdev\b/i.test(`${script.name} ${script.command}`)
  );
}

/** False while an earlier click is still starting the script. */
export function claimScriptStart(threadRef: ScopedThreadRef, scriptId: string): boolean {
  const key = devScriptKey(threadRef, scriptId);
  if (useDevServerStore.getState().startingKeys.includes(key)) return false;
  useDevServerStore.setState((state) => ({ startingKeys: [...state.startingKeys, key] }));
  return true;
}

export function releaseScriptStart(threadRef: ScopedThreadRef, scriptId: string): void {
  const key = devScriptKey(threadRef, scriptId);
  useDevServerStore.setState((state) => ({
    startingKeys: state.startingKeys.filter((entry) => entry !== key),
  }));
}

export function settleScriptStart(threadRef: ScopedThreadRef, scriptId: string): void {
  // The server takes a moment to report the terminal as busy.
  setTimeout(() => releaseScriptStart(threadRef, scriptId), START_SETTLE_MS);
}

export function rememberScriptTerminal(
  threadRef: ScopedThreadRef,
  scriptId: string,
  terminalId: string,
): void {
  useDevServerStore.setState((state) => ({
    terminalIds: { ...state.terminalIds, [devScriptKey(threadRef, scriptId)]: terminalId },
  }));
}

export function waitingDevServerTab(threadRef: ScopedThreadRef): WaitingTab | undefined {
  return useDevServerStore.getState().waitingTabs[scopedThreadKey(threadRef)];
}

export function findScriptServer<Server extends DiscoveredLocalServer>(input: {
  readonly servers: ReadonlyArray<Server>;
  readonly threadRef: ScopedThreadRef;
  readonly script: Pick<ProjectScript, "id" | "previewUrl">;
  readonly terminalIds: Readonly<Record<string, string>>;
}): Server | null {
  // Servers of unknown scripts still count, as an agent or an earlier session may have started it.
  const { servers, threadRef, script, terminalIds } = input;
  const ownKey = devScriptKey(threadRef, script.id);
  const threadPrefix = devScriptKey(threadRef, "");
  const otherTerminalIds = new Set(
    Object.entries(terminalIds).flatMap(([key, terminalId]) =>
      key !== ownKey && key.startsWith(threadPrefix) ? [terminalId] : [],
    ),
  );
  const ownTerminalId = terminalIds[ownKey];
  const own = servers.filter(
    (server) => ownTerminalId !== undefined && server.terminal?.terminalId === ownTerminalId,
  );
  const candidates =
    own.length > 0
      ? own
      : servers.filter(
          (server) => server.terminal === null || !otherTerminalIds.has(server.terminal.terminalId),
        );
  const previewPort = script.previewUrl ? Number(URL.parse(script.previewUrl)?.port) : null;
  return candidates.find((server) => server.port === previewPort) ?? candidates[0] ?? null;
}

/** Waits for the atom's first known value, then lets go of it. Null when none comes in time. */
function readOnce<A, B>(atom: Atom.Atom<A>, select: (value: A) => B | null | undefined) {
  return new Promise<B | null>((resolve) => {
    const finish = (value: B | null) => {
      clearTimeout(timer);
      queueMicrotask(() => unsubscribe());
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), READ_TIMEOUT_MS);
    const unsubscribe = appAtomRegistry.subscribe(
      atom,
      (value) => {
        const selected = select(value);
        if (selected != null) finish(selected);
      },
      { immediate: true },
    );
  });
}

/** Read on demand, so an open chat does not keep the server's port scan running. */
export const readThreadServers = (threadRef: ScopedThreadRef) =>
  readOnce(discoveredServersAtom(threadRef), (result) =>
    result._tag === "Success"
      ? result.value.servers.filter((server) => isThreadServer(server, threadRef.threadId))
      : null,
  );

/** True only when nothing is known to run in the thread, so a second server never starts. */
export async function isThreadIdle(threadRef: ScopedThreadRef): Promise<boolean> {
  const [servers, sessions] = await Promise.all([
    readThreadServers(threadRef),
    readOnce(
      knownTerminalSessionsAtom(threadRef.environmentId, threadRef.threadId),
      (known) => known,
    ),
  ]);
  return (
    servers?.length === 0 &&
    sessions !== null &&
    selectRunningSubprocessTerminalIds(sessions).length === 0
  );
}
