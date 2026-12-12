/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { MascotChoiceProvider, useMascotChoice } from "./mascot-choice";

const dots = [{ id: "researcher", mascot: "creature-fox" }];

function Icon({ testID }: { testID: string }) {
  return <span data-testid={testID}>{useMascotChoice("researcher") ?? "automatic"}</span>;
}

// A phone sheet renders its content outside the Bots screen's providers.
function Screen({ open }: { open: boolean }) {
  return (
    <>
      {open ? (
        <MascotChoiceProvider dots={dots}>
          <Icon testID="page" />
        </MascotChoiceProvider>
      ) : null}
      <Icon testID="sheet" />
    </>
  );
}

afterEach(cleanup);

it("shows a Bot's chosen icon in a sheet drawn outside the Bots screen", () => {
  const view = render(<Screen open />);
  expect(screen.getByTestId("page").textContent).toBe("creature-fox");
  expect(screen.getByTestId("sheet").textContent).toBe("creature-fox");

  view.rerender(<Screen open={false} />);
  expect(screen.getByTestId("sheet").textContent).toBe("automatic");
});
