import type { ReactElement } from "react";
import { render, type RenderOptions } from "@testing-library/react";
import { CoreRegistriesProvider } from "./testing";

/**
 * `render` with the app's registries around the tree, as every screen has them in the app.
 * Menus, dialogs and sheets register an overlay and throw without them.
 */
export function renderWithRegistries(
  ui: ReactElement,
  options: Omit<RenderOptions, "wrapper"> = {},
) {
  return render(ui, { ...options, wrapper: CoreRegistriesProvider });
}
