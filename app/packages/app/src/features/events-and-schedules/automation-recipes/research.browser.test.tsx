import React from "react";
import { act, cleanup } from "@testing-library/react";
import { renderWithRegistries as renderPanel } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaFrameContext, SafeAreaInsetsContext } from "react-native-safe-area-context";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
const PADDED_FIXTURE = { padding: 16 };
const WIDE_FIXTURE = { maxWidth: 760, padding: 16 };
const SAFE_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const noNavigation = () => undefined;
const fixture = vi.hoisted(() => ({ compact: false, dark: false }));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("expo-router", () => {
  const router = { push: vi.fn(), replace: vi.fn(), dismissTo: vi.fn(), back: vi.fn() };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    usePathname: () => "/",
  };
});
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<object>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.dark ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: fixture.compact ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", inset: 0 },
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});
import { i18n } from "@/i18n/i18next";
import { AutomationRecipesPanel } from "./panel";
import { openAutomationRecipes } from "./model";
import type { ResearchChannelId, ResearchChannelReport, ResearchPort } from "./research";
function SheetFixtureFrame({ children }: { children: React.ReactNode }) {
  const frame = React.useMemo(
    () => ({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }),
    [],
  );
  const rootStyle = React.useMemo(() => ({ height: frame.height }), [frame.height]);
  return (
    <SafeAreaFrameContext.Provider value={frame}>
      <SafeAreaInsetsContext.Provider value={SAFE_INSETS}>
        <GestureHandlerRootView style={rootStyle}>
          <BottomSheetModalProvider>
            <ReducedMotionConfig mode={ReduceMotion.Always} />
            {children}
          </BottomSheetModalProvider>
        </GestureHandlerRootView>
      </SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  );
}
function render(element: React.ReactElement) {
  return renderPanel(element, { wrapper: SheetFixtureFrame });
}
beforeAll(async () => {
  await i18n.changeLanguage("en");
  const url = new URL("../../../../public/fonts/source-sans-3.woff2", import.meta.url).href;
  for (const family of ["Source Sans 3", "System"]) {
    const font = new FontFace(family, `url("${url}")`, { weight: "200 900", style: "normal" });
    document.fonts.add(await font.load());
  }
  await document.fonts.ready;
});
afterEach(async () => {
  cleanup();
  if (i18n.language !== "en") await i18n.changeLanguage("en");
});

/** Synthetic browser fixture; actual themed panel with an injected research owner. */
async function captureResearchFixture(name: string, width: number) {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = fixture.dark ? darkTheme : lightTheme;
  document.body.style.backgroundColor = theme.colors.background;
  document.body.style.color = theme.colors.foreground;
  await document.fonts.ready;
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await page.screenshot({
    path: `../../../../../../../output/v020-ecc-20261024/research-first/${name}-${width}.png`,
    fullPage: true,
  });
}

const reports: Record<ResearchChannelId, Omit<ResearchChannelReport, "channel" | "query">> = {
  "project-modules": {
    availability: "available",
    coverage: "partial",
    sources: [
      {
        id: "module:app-preview",
        label: "Existing app preview module",
        kind: "project",
        revision: "src-r1",
        url: null,
      },
    ],
    gaps: ["No installed app preview was checked."],
  },
  "amble-tools-skills": {
    availability: "unavailable",
    coverage: "none",
    sources: [],
    gaps: [],
  },
  "package-references": {
    availability: "available",
    coverage: "complete",
    sources: [
      {
        id: "pkg:expo-image",
        label: "Expo image preview package",
        kind: "package",
        revision: "15.0.0",
        url: null,
      },
    ],
    gaps: [],
  },
};

for (const width of [1280, 390])
  test(`research-first records existing-owner coverage and inserts an unsent recommendation at ${width}`, async () => {
    fixture.compact = width < 700;
    fixture.dark = width < 700;
    await page.viewport(width, 1400);
    const model = openAutomationRecipes();
    model.select("fix-bug");
    model.edit("Retained bug request.");
    model.setChecks([
      {
        id: "affected-check",
        label: "Affected feature verification",
        owner: "project-review",
        definitionRevision: "definition-v1",
        availability: "available",
      },
    ]);
    model.selectCheck("affected-check");
    model.select("research-first");
    const inspect = vi.fn<ResearchPort["inspect"]>(async (request) => ({
      type: "channel",
      report: {
        ...reports[request.channel],
        channel: request.channel,
        query: request.query,
      },
    }));
    const onUse = vi.fn(async (_selection: { text: string; files: unknown[] }) => undefined);
    const view = render(
      <div style={WIDE_FIXTURE}>
        <AutomationRecipesPanel
          model={model}
          active
          applying={false}
          evidence={null}
          onUse={onUse}
          onOpenAgentSoftware={noNavigation}
          onOpenTools={noNavigation}
          onOpenSkills={noNavigation}
          onOpenPlugins={noNavigation}
          researchPort={{ inspect }}
        />
      </div>,
    );
    await page.getByRole("button", { name: "Research notes", exact: true }).click();
    const topic = "Add an image preview to the existing app";
    await page.getByRole("textbox", { name: "Research topic", exact: true }).fill(topic);
    await page.getByRole("button", { name: "Inspect Project modules", exact: true }).click();
    await expect
      .element(
        page.getByText(
          "Existing app preview module [module:app-preview] · project · revision src-r1",
          { exact: true },
        ),
      )
      .toBeVisible();
    await page.getByRole("button", { name: "Inspect Amble tools and skills", exact: true }).click();
    await expect
      .element(
        page.getByText("Unavailable. Do not treat this as no existing option.", { exact: true }),
      )
      .toBeVisible();
    await page
      .getByRole("button", { name: "Inspect Packages and references", exact: true })
      .click();
    await expect
      .element(
        page.getByText("Expo image preview package [pkg:expo-image] · package · revision 15.0.0", {
          exact: true,
        }),
      )
      .toBeVisible();
    await page
      .getByRole("button", { name: "Recommendation (Choose adopt, extend or build)", exact: true })
      .click();
    // The picker is a listbox, so its rows are options.
    await page.getByRole("option", { name: "Extend existing", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Recommendation reason", exact: true })
      .fill("Reuse the existing preview owner.");
    await page
      .getByRole("textbox", { name: "Additional sources (one per line)", exact: true })
      .fill("src/features/app-development/app-preview/README.md");
    const request =
      "Apply the existing preview owner to the image preview and report the remaining gaps.";
    await page.getByRole("textbox", { name: "Recipe request", exact: true }).fill(request);
    act(() => model.select("fix-bug"));
    expect(model.request()).toContain("definition-v1");
    act(() => model.select("research-first"));
    await page.getByRole("button", { name: "Research notes", exact: true }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Research topic", exact: true }))
      .toHaveValue(topic);
    await expect
      .element(page.getByRole("textbox", { name: "Recipe request", exact: true }))
      .toHaveValue(request);
    expect(onUse).not.toHaveBeenCalled();
    expect(view.container.scrollWidth).toBeLessThanOrEqual(width);
    await captureResearchFixture("research-first-coverage", width);
    await page.getByRole("button", { name: "Add recipe to request", exact: true }).click();
    expect(onUse).toHaveBeenCalledOnce();
    const text = onUse.mock.calls[0][0].text;
    expect(text).toContain(
      "Packages and references: available · complete · reported by inspection",
    );
    expect(text).toContain(
      "Expo image preview package [pkg:expo-image] · package · revision 15.0.0",
    );
    expect(text).toContain("Search: Add an image preview to the existing app");
    expect(text).toContain("Amble tools and skills: unavailable · none · reported by inspection");
    expect(text).toContain("Unavailable: do not treat this as no existing option.");
    expect(text).toContain("Recommendation: Extend existing — Reuse the existing preview owner.");
    expect(text).toContain("src/features/app-development/app-preview/README.md (recorded by you)");
    expect(text).toContain("Gaps: No installed app preview was checked.");
    expect(text).toContain("not a new approval gate");
    expect(text).not.toContain("building waits");
  });

test("long localized research notes and honest not-checked channels fit a compact phone", async () => {
  fixture.compact = true;
  fixture.dark = true;
  await page.viewport(390, 1600);
  const copy = {
    researchNotes:
      "Notes de recherche avant de construire une fonctionnalité avec des sources et des limites bien visibles",
    researchNotesHide:
      "Masquer les notes de recherche détaillées et les sources enregistrées pour cette recette",
    researchTopic:
      "Sujet de recherche et fonctionnalité envisagée pour le projet existant et ses modules",
    researchChannelProject:
      "Modules existants du projet et propriétaires de fonctionnalités déjà documentés",
    researchChannelTools:
      "Outils et compétences Amble actuellement disponibles sur cet ordinateur et ses profils",
    researchChannelPackages:
      "Paquets maintenus et implémentations de référence à examiner avant de construire",
  };
  await act(async () => {
    i18n.addResourceBundle("long-test", "translation", { automationRecipes: copy }, true, true);
    await i18n.changeLanguage("long-test");
  });
  const model = openAutomationRecipes();
  model.select("research-first");
  const onUse = vi.fn(async (_selection: { text: string; files: unknown[] }) => undefined);
  const view = render(
    <div style={PADDED_FIXTURE}>
      <AutomationRecipesPanel
        model={model}
        active
        applying={false}
        evidence={null}
        onUse={onUse}
        onOpenAgentSoftware={noNavigation}
        onOpenTools={noNavigation}
        onOpenSkills={noNavigation}
        onOpenPlugins={noNavigation}
      />
    </div>,
  );
  await page.getByRole("button", { name: copy.researchNotes, exact: true }).click();
  await expect.element(page.getByText(copy.researchChannelProject, { exact: true })).toBeVisible();
  await expect
    .element(
      page.getByText(
        "Channel inspection is not connected on this computer. Channels stay not checked; record sources below or in the editable request.",
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(
      page
        .getByText(
          "Not checked. Treat this channel as unknown, not as evidence that no existing option exists.",
          { exact: true },
        )
        .first(),
    )
    .toBeVisible();
  await page
    .getByRole("textbox", { name: copy.researchTopic, exact: true })
    .fill(
      "Ajouter un aperçu d’image dans le projet existant avec un texte très long pour vérifier la mise en page compacte et la lisibilité",
    );
  expect(onUse).not.toHaveBeenCalled();
  expect(view.container.scrollWidth).toBeLessThanOrEqual(390);
  await captureResearchFixture("research-first-long-localized", 390);
  await page.getByRole("button", { name: "Add recipe to request", exact: true }).click();
  expect(onUse).toHaveBeenCalledOnce();
  expect(onUse.mock.calls[0][0].text).toContain(
    "Unknown: not checked; do not treat this as no existing option.",
  );
});
