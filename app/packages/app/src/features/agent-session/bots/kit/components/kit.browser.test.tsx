import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import Archive from "lucide-react-native/icons/archive";
import Bell from "lucide-react-native/icons/bell";
import Settings from "lucide-react-native/icons/settings";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { setBotsLocale } from "../strings";
import { botsColor, type BotsRole } from "../tokens";
import {
  AppStateIcon,
  BotIntro,
  BotListArrangement,
  BotTile,
  BotTileDetails,
  useBotListEntries,
  Card,
  ChoiceList,
  cn,
  ConversationRow,
  EmptyState,
  iconRole,
  IconButton,
  initialsOf,
  kitIconSize,
  ListHeading,
  ListRow,
  LoadMore,
  MenuRow,
  Notice,
  PersonAvatar,
  PrimaryButton,
  Row,
  Rows,
  Screen,
  ScrollScreen,
  SearchField,
  Section,
  Segmented,
  SettingRow,
  SheetTitle,
  SwipeRow,
  Text,
  Toggle,
} from "./index";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));

vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...original,
    useUnistyles: () => ({ theme: theme(), rt: original.useUnistyles().rt }),
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(styles(theme()), key),
            ownKeys: () => Reflect.ownKeys(styles(theme())),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(styles(theme()), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("react-i18next", () => {
  const translation = { t: (key: string) => key };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
// A Bot's face is its pet; the pet library is covered by its own tests.
vi.mock("../../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
    React.createElement("div", { "data-testid": `pet-${identity}`, style: { width: size } }),
}));

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.unstubAllGlobals();
});

async function mount(node: React.ReactNode, width = 1440, mode: "light" | "dark" = "light") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = mode;
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        {node}
      </>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

/** A CSS color as the browser computes it, so theme values compare with computed styles. */
function computed(color: string): string {
  const probe = document.createElement("div");
  probe.style.color = color;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

function role(theme: Theme, name: BotsRole): string {
  return computed(botsColor(theme, name));
}

function testId(id: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  if (!found) throw new Error(`no element ${id}`);
  return found;
}

const noop = () => undefined;
const onDelete = vi.fn();
const DELETE_ACTION = { label: "Delete Weekly report", icon: Archive, onPress: onDelete };
const ENABLED = <Toggle value label="Enabled" onValueChange={noop} />;

function Gallery({ onRow = noop }: { onRow?: () => void }) {
  return (
    <Screen>
      <ScrollScreen testID="scroll">
        <Text variant="title">Bots</Text>
        <Text testID="body">Body</Text>
        <Text testID="muted" tone="muted">
          Muted
        </Text>
        <Section title="Parts" testID="section">
          <Rows testID="rows">
            <Row icon={Settings} title="Setup" description="Name and look" onPress={onRow} />
            <Row icon={Archive} title="Delete bot" tone="danger" onPress={noop} disabled />
            <Row title="Plain" trailing={ENABLED} />
          </Rows>
        </Section>
        <Card highlighted testID="card">
          <Text>Card</Text>
        </Card>
        <Notice message="Unable to load. Try again." testID="notice" />
        <EmptyState title="No routines yet" icon={Bell} testID="empty" />
        <ListHeading>Earlier</ListHeading>
        <ListRow title="Weekly report" description="Every Monday" chevron onPress={noop} />
        <SettingRow icon={Settings} title="Bots settings" value="Default" onPress={noop} />
        <PersonAvatar name="Ada Lovelace" />
        <AppStateIcon state="connected" label="Mail is connected" />
        <PrimaryButton onPress={noop}>Create</PrimaryButton>
        <IconButton icon={Settings} label="Settings" onPress={noop} />
        <IconButton icon={Settings} label="Add" variant="outline" onPress={noop} />
        <LoadMore more loading={false} onPress={noop} />
        <SearchField value="" onChangeText={noop} placeholder="Search Bots" />
        <BotTile name="Writer" seed="writer" status="Ready when you are" onPress={noop} />
        <BotIntro name="Writer" seed="writer" about="Drafts and edits" />
        <ConversationRow
          name="Launch notes"
          bots={[{ id: "writer", name: "Writer", seed: "writer" }]}
          lastMessage="Done."
          when="9:41"
          onPress={noop}
        />
        <SheetTitle title="Hidden" />
      </ScrollScreen>
    </Screen>
  );
}

const details = () => ({ extra: <span data-testid="extra-writer">Billing</span> });
const arrange = <Bot extends { id: string }>(bots: readonly Bot[]) => [
  { kind: "heading" as const, key: "h", node: <span data-testid="heading">Launch</span> },
  ...bots.map((bot) => ({ kind: "bot" as const, key: bot.id, bot })),
];
function List() {
  const entries = useBotListEntries([{ id: "writer" }]);
  return (
    <>
      {entries.map((entry) =>
        entry.kind === "heading" ? (
          <React.Fragment key={entry.key}>{entry.node}</React.Fragment>
        ) : entry.kind === "bot" ? (
          <BotTile key={entry.key} name="Writer" seed={entry.bot.id} onPress={noop} />
        ) : null,
      )}
    </>
  );
}

describe("Bots kit", () => {
  it("speaks the app's language: words, labels, buttons, switches and menus", async () => {
    setBotsLocale("es");
    try {
      const container = await mount(
        <>
          <Section title="Skills">
            <EmptyState title="No routines yet" icon={Bell} />
            <Toggle value label="Edit memory" onValueChange={noop} />
            <Notice message="Could not load this screen." />
          </Section>
          <IconButton icon={Settings} label="Close" onPress={noop} />
          <IconButton icon={Settings} label="Search" variant="outline" onPress={noop} />
          <PrimaryButton>Create</PrimaryButton>
          <MenuRow
            title="Schedule"
            description="Paused"
            groups={[{ choices: [{ id: "a", title: "Run now" }] }]}
            onPick={noop}
          />
        </>,
      );
      await expect.element(page.getByText("Habilidades")).toBeVisible();
      await expect.element(page.getByText("Aún no hay rutinas")).toBeVisible();
      await expect.element(page.getByText("No se pudo cargar esta pantalla.")).toBeVisible();
      await expect.element(page.getByRole("switch", { name: "Editar recuerdo" })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Cerrar" })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Buscar" })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Crear" })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Horario, En pausa" })).toBeVisible();
      await page.getByRole("button", { name: "Horario, En pausa" }).click();
      await expect.element(page.getByText("Ejecutar ahora")).toBeVisible();
      // Nothing of it is left in English.
      expect(container.textContent).not.toContain("No routines yet");
    } finally {
      setBotsLocale("en");
    }
  });

  for (const mode of ["light", "dark"] as const) {
    for (const width of [1440, 390]) {
      it(`${mode} ${width}px draws every part with the Bots roles`, async () => {
        const theme = mode === "dark" ? darkTheme : lightTheme;
        const container = await mount(<Gallery />, width, mode);
        const scroll = testId("scroll");
        expect(getComputedStyle(scroll).backgroundColor).toBe(role(theme, "background"));
        expect(getComputedStyle(testId("body")).color).toBe(role(theme, "foreground"));
        expect(getComputedStyle(testId("muted")).color).toBe(role(theme, "muted-foreground"));
        const card = getComputedStyle(testId("card"));
        expect(card.borderTopColor).toBe(role(theme, "ring"));
        expect(card.backgroundColor).toBe(role(theme, "card"));
        expect(getComputedStyle(testId("rows")).backgroundColor).toBe(role(theme, "card"));
        await expect.element(page.getByText("Unable to load. Try again.")).toBeVisible();
        await expect.element(page.getByText("No routines yet")).toBeVisible();
        await expect.element(page.getByRole("img", { name: "Ada Lovelace" })).toBeVisible();
        await expect.element(page.getByRole("switch", { name: "Enabled" })).toBeVisible();
        await expect.element(page.getByRole("button", { name: "Writer" })).toBeVisible();
        expect(container.textContent).not.toContain("Hidden");
        // Every pressable row is at least a touch target tall, at both widths.
        for (const name of ["Setup", "Weekly report", "Bots settings, Default"]) {
          const row = page.getByRole("button", { name, exact: true }).element();
          expect(row.getBoundingClientRect().height, name).toBeGreaterThanOrEqual(44);
        }
        // Reading surfaces sit in the 720 column.
        expect(testId("section").getBoundingClientRect().width).toBeLessThanOrEqual(720);
      });
    }
  }

  it("rows press, hover with the fill, focus with the ring and stay still when disabled", async () => {
    const onRow = vi.fn();
    await mount(<Gallery onRow={onRow} />);
    const setup = page.getByRole("button", { name: "Setup" });
    await setup.click();
    expect(onRow).toHaveBeenCalledTimes(1);
    await setup.hover();
    await vi.waitFor(() =>
      expect(getComputedStyle(setup.element()).backgroundColor).toBe(
        role(lightTheme, "fill-hover"),
      ),
    );
    const disabled = page.getByRole("button", { name: "Delete bot" }).element();
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    expect(getComputedStyle(disabled).opacity).toBe("0.5");
    (page.getByRole("button", { name: "Bots settings, Default" }).element() as HTMLElement).focus();
    await act(async () => userEvent.keyboard("{Shift>}{Tab}{/Shift}"));
    const focused = document.activeElement as HTMLElement;
    expect(focused.getAttribute("aria-label")).toBe("Weekly report");
    await vi.waitFor(() =>
      expect(getComputedStyle(focused).outlineColor).toBe(role(lightTheme, "ring")),
    );
  });

  it("choice lists, segments and switches answer only a person's press", async () => {
    const onChoice = vi.fn();
    const onSegment = vi.fn();
    const onToggle = vi.fn();
    await mount(
      <Screen>
        <ChoiceList
          label="When to ask"
          value="always"
          onChange={onChoice}
          options={[
            { value: "always", label: "Always ask" },
            { value: "never", label: "Never ask" },
          ]}
        />
        <Segmented
          label="View"
          value="chats"
          onChange={onSegment}
          options={[
            { value: "chats", label: "Chats" },
            { value: "setup", label: "Setup" },
          ]}
        />
        <Toggle value={false} label="Notify me" onValueChange={onToggle} />
        <Toggle value disabled label="Locked" onValueChange={onToggle} />
      </Screen>,
    );
    expect(onChoice).not.toHaveBeenCalled();
    await page.getByRole("radio", { name: "Always ask" }).click();
    expect(onChoice).not.toHaveBeenCalled();
    await page.getByRole("radio", { name: "Never ask" }).click();
    expect(onChoice).toHaveBeenCalledWith("never");
    await page.getByText("Setup").click();
    expect(onSegment).toHaveBeenCalledWith("setup");
    await page.getByRole("switch", { name: "Notify me" }).click();
    expect(onToggle).toHaveBeenCalledWith(true);
    await page.getByRole("switch", { name: "Locked" }).click({ force: true });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("a menu row opens its choices and a disabled one opens nothing", async () => {
    const onPick = vi.fn();
    await mount(
      <Screen>
        <Rows>
          <MenuRow
            title="Computer"
            description="Ask first"
            testID="menu"
            onPick={onPick}
            groups={[
              {
                title: "Answer",
                choices: [
                  { id: "ask", title: "Ask first", on: true },
                  { id: "allow", title: "Allow" },
                ],
              },
            ]}
          />
          <MenuRow
            title="Browser"
            description="Allow"
            disabled
            onPick={onPick}
            groups={[{ choices: [{ id: "ask", title: "Ask first" }] }]}
          />
        </Rows>
      </Screen>,
    );
    await page.getByRole("button", { name: "Computer, Ask first" }).click();
    await page.getByTestId("menu-allow").click();
    expect(onPick).toHaveBeenCalledWith("allow");
    expect(page.getByRole("button", { name: "Browser, Allow" }).query()).toBeNull();
  });

  it("a row's extra action runs only from its own menu item", async () => {
    onDelete.mockClear();
    await mount(
      <Screen>
        <SwipeRow action={DELETE_ACTION}>
          <ListRow title="Weekly report" onPress={noop} />
        </SwipeRow>
      </Screen>,
    );
    await page.getByRole("button", { name: "Weekly report" }).click();
    expect(onDelete).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Weekly report" }).click({ button: "right" });
    await page.getByText("Delete Weekly report").click();
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("draws what the frame adds under a Bot's lines, and the headings it puts between Bots", async () => {
    await mount(
      <BotListArrangement.Provider value={arrange}>
        <BotTileDetails.Provider value={details}>
          <List />
        </BotTileDetails.Provider>
      </BotListArrangement.Provider>,
    );
    await expect.element(page.getByTestId("heading")).toBeVisible();
    await expect.element(page.getByTestId("extra-writer")).toBeVisible();
  });

  it("keeps the shared names' meanings and the app's icon steps", () => {
    expect(iconRole("accent-muted")).toBe("muted-foreground");
    expect(iconRole("accent-accent")).toBe("primary");
    expect(iconRole("accent-danger")).toBe("destructive");
    expect(iconRole("ring")).toBe("ring");
    expect(iconRole("accent-unknown")).toBe("foreground");
    expect(kitIconSize(12)).toBe(lightTheme.iconSize.sm);
    expect(kitIconSize(16)).toBe(lightTheme.iconSize.md);
    expect(kitIconSize(22)).toBe(lightTheme.iconSize.md);
    expect(kitIconSize(34)).toBe(34);
    expect(initialsOf("ada.lovelace@example.com")).toBe("AL");
    expect(initialsOf("")).toBe("");
    expect(cn("a", false, null, "b", undefined)).toBe("a b");
  });
});
