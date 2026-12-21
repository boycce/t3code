import {
  mapAtomCommandResult,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import type { ProjectScript, ScopedThreadRef } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";

import type { BrowserSettingsReadError, OpenPreviewMutation } from "~/browser/openFileInPreview";
import { waitingDevServerTab } from "~/lib/devServerScript";
import { previewNavStatus, readThreadPreviewState } from "~/previewStateStore";
import { selectSelectedRightPanelSurface, useRightPanelStore } from "~/rightPanelStore";

import { loadDevServerTab } from "./loadDevServerTab";
import { openPreviewSession } from "./openPreviewSession";

/** Shows a blank browser tab that loads the script's server once it is up. */
export async function showDevServerTab<E>(input: {
  readonly threadRef: ScopedThreadRef;
  readonly script: Pick<ProjectScript, "id" | "previewUrl">;
  readonly openPreview: OpenPreviewMutation<E>;
}): Promise<AtomCommandResult<void, E | BrowserSettingsReadError>> {
  const { threadRef, script } = input;
  const show = (tabId: string) => {
    if (waitingDevServerTab(threadRef)?.tabId !== tabId) loadDevServerTab(threadRef, script, tabId);
    useRightPanelStore.getState().openBrowser(threadRef, tabId);
  };
  const { sessions, desktopByTabId } = readThreadPreviewState(threadRef);
  const isBlank = (tabId: string) =>
    sessions[tabId] !== undefined &&
    previewNavStatus(sessions[tabId], desktopByTabId[tabId] ?? null)._tag === "Idle";

  const selected = selectSelectedRightPanelSurface(
    useRightPanelStore.getState().byThreadKey,
    threadRef,
  );
  const blankTabId = [
    selected?.kind === "preview" ? selected.resourceId : null,
    waitingDevServerTab(threadRef)?.tabId,
  ].find((tabId) => tabId != null && isBlank(tabId));
  if (blankTabId) {
    show(blankTabId);
    return AsyncResult.success(undefined);
  }
  const result = await openPreviewSession({ openPreview: input.openPreview, threadRef });
  return mapAtomCommandResult(result, (snapshot) => show(snapshot.tabId));
}
