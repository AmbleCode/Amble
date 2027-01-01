/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { CheckoutCommitItem } from "./checkout-commit-item";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  run: vi.fn(),
  error: vi.fn(),
  show: vi.fn(),
  supported: true,
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: mocks.confirm }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => mocks.supported }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({ runGitHistory: mocks.run }),
}));
vi.mock("@/contexts/toast-context", () => ({
  useToast: () => ({ error: mocks.error, show: mocks.show }),
}));
vi.mock("@/git/query-keys", () => ({ invalidateCheckoutGitQueriesForClient: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenuItem: ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) => (
    <button type="button" onClick={onSelect}>
      {children}
    </button>
  ),
}));

const commit = "a".repeat(40);
const choose = () => {
  render(<CheckoutCommitItem serverId="host" cwd="/repo" commit={commit} disabled={false} />);
  fireEvent.click(screen.getByRole("button"));
};

beforeEach(() => {
  mocks.supported = true;
  mocks.run.mockResolvedValue({ error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("changes nothing when the confirmation is cancelled", async () => {
  mocks.confirm.mockResolvedValue(false);
  choose();
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalledTimes(1));
  expect(mocks.run).not.toHaveBeenCalled();
});

it("checks out exactly the chosen commit after confirming", async () => {
  mocks.confirm.mockResolvedValue(true);
  choose();
  await waitFor(() => expect(mocks.show).toHaveBeenCalled());
  expect(mocks.run).toHaveBeenCalledWith("write", {
    cwd: "/repo",
    op: "commit_action",
    input: { op: "checkout", hash: commit },
  });
});

it("shows Git's refusal and does not report success", async () => {
  mocks.confirm.mockResolvedValue(true);
  mocks.run.mockResolvedValue({ error: "local changes would be overwritten" });
  choose();
  await waitFor(() =>
    expect(mocks.error).toHaveBeenCalledWith("local changes would be overwritten"),
  );
  expect(mocks.show).not.toHaveBeenCalled();
});

it("is not offered by a computer that cannot run it", () => {
  mocks.supported = false;
  render(<CheckoutCommitItem serverId="host" cwd="/repo" commit={commit} disabled={false} />);
  expect(screen.queryByRole("button")).toBeNull();
});
