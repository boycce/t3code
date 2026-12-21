import { ProviderDriverKind } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import { SidebarProvider } from "../ui/sidebar";
import { UsageItem } from "./SidebarUsageItem";

const now = Date.parse("2026-12-13T08:00:00Z");

function entry(key: string, first = 86, second = 32) {
  const session = {
    id: "primary",
    kind: "session",
    label: "Session",
    usedPercent: 100 - first,
    resetsAt: "2026-12-13T10:30:00Z",
    windowDurationMins: 300,
  } as const;
  const weekly = {
    id: "secondary",
    kind: "weekly",
    label: "Weekly",
    usedPercent: 100 - second,
    resetsAt: "2026-12-15T02:00:00Z",
    windowDurationMins: 10080,
  } as const;
  return {
    account: {
      key,
      driver: ProviderDriverKind.make(key),
      displayName: null,
      email: "private@example.invalid",
      plan: undefined,
      environments: [],
      sourceLabel: "Work",
      accentColor: "#2678be",
      redeem: null,
      limits: { checkedAt: new Date(now).toISOString(), windows: [session, weekly] },
    },
    connected: true,
  };
}

it("shows every account on hover, masks email, follows time and opens usage on click", async () => {
  const entries = [entry("codex"), entry("claudeAgent", 45, 0)];
  const onClick = vi.fn();
  const item = (time: number) => (
    <SidebarProvider>
      <UsageItem entries={entries} now={time} onClick={onClick} />
    </SidebarProvider>
  );
  await using screen = await render(item(now));
  const button = screen.getByRole("button", { name: "Usage" });
  await button.hover();
  await expect.element(page.getByText("86% left")).toBeVisible();
  await expect.element(page.getByText("32% left")).toBeVisible();
  await expect.element(page.getByText("45% left")).toBeVisible();
  await expect.element(page.getByText("in 2h 30m").first()).toBeVisible();
  expect(document.body.innerHTML).not.toContain("private@example.invalid");
  await screen.rerender(item(now + 150 * 60000));
  await expect.element(page.getByText("Awaiting update").first()).toBeVisible();
  await expect.element(page.getByText("86% left")).toBeVisible();
  await button.click();
  expect(onClick).toHaveBeenCalledTimes(1);
});

it("shows every limit when an account has several sessions", async () => {
  const base = entry("antigravity");
  const windows = [
    { id: "gemini-5h", kind: "session", label: "Session", usedPercent: 9 },
    { id: "gemini-weekly", kind: "weekly", label: "Weekly", usedPercent: 5 },
    { id: "3p-5h", kind: "session", label: "Claude and GPT session", usedPercent: 0 },
    { id: "3p-weekly", kind: "weekly", label: "Claude and GPT weekly", usedPercent: 0 },
  ] as const;
  const account = { ...base.account, limits: { ...base.account.limits, windows } };
  await using screen = await render(
    <SidebarProvider>
      <UsageItem entries={[{ account, connected: true }]} now={now} onClick={vi.fn()} />
    </SidebarProvider>,
  );
  await screen.getByRole("button", { name: "Usage" }).hover();
  for (const { label } of windows) {
    await expect.element(page.getByText(label, { exact: true })).toBeVisible();
  }
});

it("supports keyboard focus, Escape and activation for stale incomplete readings", async () => {
  const onClick = vi.fn();
  await using screen = await render(
    <SidebarProvider>
      <UsageItem entries={[{ ...entry("codex"), connected: false }]} now={now} onClick={onClick} />
    </SidebarProvider>,
  );
  await userEvent.keyboard("{Tab}");
  await expect.element(page.getByText(/Last known usage\./)).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  await expect.element(screen.getByRole("button")).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  expect(onClick).toHaveBeenCalledTimes(1);
});

it.each([
  [100, 100, "0%"],
  [86, 32, "68%"],
  [0, 50, "100%"],
])("empties the icon from the top for the lowest limit", async (first, second, used) => {
  await using screen = await render(
    <SidebarProvider>
      <UsageItem
        entries={[entry("codex", 100, 100), entry("claudeAgent", first, second)]}
        now={now}
        onClick={vi.fn()}
      />
    </SidebarProvider>,
  );
  const icon = screen.getByRole("button", { name: "Usage" }).element().querySelector("svg")!;
  const stops = [...icon.querySelectorAll("stop")];
  expect(stops.map((stop) => stop.getAttribute("offset"))).toEqual([used, used]);
  expect(icon.getAttribute("stroke")).toBe(`url(#${icon.querySelector("linearGradient")!.id})`);
});

it("keeps the plain usage button when no account reports limits", async () => {
  const onClick = vi.fn();
  await using screen = await render(
    <SidebarProvider>
      <UsageItem entries={[]} now={now} onClick={onClick} />
    </SidebarProvider>,
  );
  await screen.getByRole("button", { name: "Usage" }).click();
  expect(onClick).toHaveBeenCalledTimes(1);
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});
