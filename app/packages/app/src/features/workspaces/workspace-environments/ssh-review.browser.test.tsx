import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AddRemoteSshHostModal } from "@/hosts/add-host/internal/add-remote-ssh-host-modal";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({ probe: vi.fn(), saved: vi.fn(), current: true }));
const close = () => undefined;
const isCurrent = () => fixture.current;
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostMutations: () => ({ probeAndUpsertRemoteSshConnection: fixture.probe }),
}));
beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.current = true;
  fixture.saved.mockReset();
  fixture.probe
    .mockReset()
    .mockResolvedValue({ profile: { serverId: "remote" }, serverId: "remote", hostname: "remote" });
});
afterEach(cleanup);

test("a recipe-provided SSH target is prefilled, stays editable and never probes until explicit Connect", async () => {
  const view = render(
    <AddRemoteSshHostModal
      visible
      initialTargetUri="ssh://dev@review.example.test:2222"
      onClose={close}
      onSaved={fixture.saved}
    />,
  );
  const input = view.getByTestId("remote-ssh-target-input") as HTMLInputElement;
  expect(input.value).toBe("ssh://dev@review.example.test:2222");
  expect(fixture.probe).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "ssh://dev@edited.example.test:2222" } });
  view.rerender(
    <AddRemoteSshHostModal
      visible
      initialTargetUri="ssh://dev@late.example.test"
      onClose={close}
      onSaved={fixture.saved}
    />,
  );
  expect(input.value).toBe("ssh://dev@edited.example.test:2222");
  fireEvent.click(view.getByTestId("remote-ssh-submit"));
  await waitFor(() =>
    expect(fixture.probe).toHaveBeenCalledWith(
      expect.objectContaining({ host: "dev@edited.example.test", sshPort: 2222 }),
    ),
  );
  await waitFor(() => expect(fixture.saved).toHaveBeenCalledTimes(1));
});

test("an originating workspace that lost access cannot start its prefilled SSH action", async () => {
  const view = render(
    <AddRemoteSshHostModal
      visible
      initialTargetUri="ssh://dev@review.example.test"
      isCurrent={isCurrent}
      onClose={close}
      onSaved={fixture.saved}
    />,
  );
  fixture.current = false;
  fireEvent.click(view.getByTestId("remote-ssh-submit"));
  expect(fixture.probe).not.toHaveBeenCalled();
  expect(fixture.saved).not.toHaveBeenCalled();
});
