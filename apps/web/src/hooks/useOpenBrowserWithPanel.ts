import * as Schema from "effect/Schema";
import { readLocalStorageValue, useLocalStorage } from "./useLocalStorage";

const OPEN_BROWSER_WITH_PANEL_KEY = "t3code.openBrowserWithPanel";
export const DEFAULT_OPEN_BROWSER_WITH_PANEL = false;

export function readOpenBrowserWithPanel(): boolean {
  return readLocalStorageValue(
    OPEN_BROWSER_WITH_PANEL_KEY,
    DEFAULT_OPEN_BROWSER_WITH_PANEL,
    Schema.Boolean,
  );
}

export function useOpenBrowserWithPanel() {
  return useLocalStorage(
    OPEN_BROWSER_WITH_PANEL_KEY,
    DEFAULT_OPEN_BROWSER_WITH_PANEL,
    Schema.Boolean,
  );
}
