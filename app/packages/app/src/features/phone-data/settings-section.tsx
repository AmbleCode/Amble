import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SettingsInputHandle } from "@getpaseo/plugin/client/ui";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@/components/settings";
import { useToast } from "@/contexts/toast-context";
import { useHosts } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";
import { phoneDataBuilt, phoneDataSupport } from "./build";
import { DEFAULT_RADIUS_M, type PlaceRule, type SavedPlace } from "./places";
import { allowPlaceMonitoring } from "./place-monitor";
import { currentFix, pickPerson, requestKindPermission } from "./platform";
import {
  HEALTH_CATEGORIES,
  NOTHING_SHARED,
  type HealthCategory,
  type PhoneDataSharing,
  type ShareLevel,
} from "./settings";
import { usePhoneDataStore, type PickedPerson } from "./store";
import type { SavedShortcut } from "./executor";

type LevelKind = "calendar" | "reminders" | "contacts";
type ToggleKind = "photos" | "location" | "placeRules" | "alarms" | "shortcuts";
const LEVEL_KINDS: readonly LevelKind[] = ["calendar", "reminders", "contacts"];
const TOGGLE_KINDS: readonly ToggleKind[] = [
  "photos",
  "location",
  "placeRules",
  "alarms",
  "shortcuts",
];

/**
 * What this phone shares with one computer. The add-on shows these controls, but the app draws
 * them and keeps the choices.
 */
export function PhoneDataSettingsSection({ serverId }: { serverId: string }) {
  if (!phoneDataBuilt()) return null;
  return <Content key={serverId} serverId={serverId} />;
}

/** The app's own question before a computer may ask for a type of information. */
function useTurnOn(serverId: string) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const computer = hosts.find((host) => host.serverId === serverId)?.label ?? serverId;
  return useCallback(
    (kind: string) =>
      confirmDialog({
        title: t("phoneData.turnOn.title", { kind }),
        message: t("phoneData.turnOn.message", { computer }),
        confirmLabel: t("phoneData.turnOn.confirm"),
      }),
    [computer, t],
  );
}

/** Runs a permission question or a system picker and says so when the answer is no. */
function useAllowed() {
  const { t } = useTranslation();
  const toast = useToast();
  return useCallback(
    async (ask: () => Promise<boolean>) => {
      const granted = await ask().catch(() => false);
      if (!granted) toast.show(t("phoneData.permissionDenied"));
      return granted;
    },
    [t, toast],
  );
}

function Content({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const support = useMemo(() => phoneDataSupport(), []);
  const saved = usePhoneDataStore((state) => state.sharing[serverId]);
  const sharing = saved ?? NOTHING_SHARED;
  const setSharing = usePhoneDataStore((state) => state.setSharing);
  const change = useCallback(
    (next: Partial<PhoneDataSharing>) => setSharing(serverId, next),
    [serverId, setSharing],
  );
  const addsThings =
    sharing.calendar === "change" || sharing.reminders === "change" || sharing.alarms;

  return (
    <SettingsSection
      title={t("phoneData.title")}
      info={t("phoneData.info")}
      testID="phone-data-settings"
    >
      <SettingsCard>
        {LEVEL_KINDS.filter((kind) => support[kind]).map((kind) => (
          <LevelRow
            key={kind}
            serverId={serverId}
            kind={kind}
            level={sharing[kind]}
            onChange={change}
          />
        ))}
        {TOGGLE_KINDS.filter((kind) => support[kind]).map((kind) => (
          <ToggleRow
            key={kind}
            serverId={serverId}
            kind={kind}
            on={sharing[kind]}
            onChange={change}
          />
        ))}
        {support.health
          ? HEALTH_CATEGORIES.map((category) => (
              <HealthRow
                key={category}
                serverId={serverId}
                category={category}
                chosen={sharing.health}
                onChange={change}
              />
            ))
          : null}
        {addsThings ? <AddRow on={sharing.addWithoutAsking} onChange={change} /> : null}
        {sharing.shortcuts && support.shortcuts ? (
          <RunRow on={sharing.runWithoutAsking} onChange={change} />
        ) : null}
      </SettingsCard>
      {sharing.contacts !== "off" ? <People /> : null}
      {sharing.shortcuts && support.shortcuts ? <Shortcuts /> : null}
      {(sharing.location || sharing.placeRules) && support.location ? (
        <Places serverId={serverId} />
      ) : null}
      <AskScreen on={sharing.askAboutScreen === true} onChange={change} />
      <Activity serverId={serverId} />
    </SettingsSection>
  );
}

type Change = (next: Partial<PhoneDataSharing>) => void;

function LevelRow({
  serverId,
  kind,
  level,
  onChange,
}: {
  serverId: string;
  kind: LevelKind;
  level: ShareLevel;
  onChange: Change;
}) {
  const { t } = useTranslation();
  const allowed = useAllowed();
  const turnOn = useTurnOn(serverId);
  const options = useMemo(
    () =>
      (["off", "read", "change"] as const).map((value) => ({
        value,
        label: t(`phoneData.levels.${value}`),
      })),
    [t],
  );
  const select = useCallback(
    async (next: ShareLevel) => {
      const more = next === "change" ? level !== "change" : next === "read" && level === "off";
      if (more && !(await turnOn(t(`phoneData.kinds.${kind}`)))) return;
      if (next !== "off" && !(await allowed(() => requestKindPermission(kind)))) return;
      onChange({ [kind]: next });
    },
    [allowed, kind, level, onChange, t, turnOn],
  );
  return (
    <SettingsSelect
      label={t(`phoneData.kinds.${kind}`)}
      {...(level === "change" ? { hint: t("phoneData.changeHint") } : {})}
      value={level}
      options={options}
      onValueChange={select}
      testID={`phone-data-${kind}`}
    />
  );
}

function ToggleRow({
  serverId,
  kind,
  on,
  onChange,
}: {
  serverId: string;
  kind: ToggleKind;
  on: boolean;
  onChange: Change;
}) {
  const { t } = useTranslation();
  const allowed = useAllowed();
  const turnOn = useTurnOn(serverId);
  const toggle = useCallback(
    async (next: boolean) => {
      const ask = () =>
        kind === "placeRules" ? allowPlaceMonitoring() : requestKindPermission(kind);
      if (next && !(await turnOn(t(`phoneData.kinds.${kind}`)))) return;
      if (next && !(await allowed(ask))) return;
      onChange({ [kind]: next });
    },
    [allowed, kind, onChange, t, turnOn],
  );
  return (
    <SettingsSwitch
      label={t(`phoneData.kinds.${kind}`)}
      value={on}
      onValueChange={toggle}
      testID={`phone-data-${kind}`}
    />
  );
}

function HealthRow({
  serverId,
  category,
  chosen,
  onChange,
}: {
  serverId: string;
  category: HealthCategory;
  chosen: HealthCategory[];
  onChange: Change;
}) {
  const { t } = useTranslation();
  const allowed = useAllowed();
  const turnOn = useTurnOn(serverId);
  const toggle = useCallback(
    async (next: boolean) => {
      const health = HEALTH_CATEGORIES.filter((entry) =>
        entry === category ? next : chosen.includes(entry),
      );
      if (next && !(await turnOn(t(`phoneData.health.${category}`)))) return;
      if (next && !(await allowed(() => requestKindPermission("health", health)))) return;
      onChange({ health });
    },
    [allowed, category, chosen, onChange, t, turnOn],
  );
  return (
    <SettingsSwitch
      label={`${t("phoneData.kinds.health")}: ${t(`phoneData.health.${category}`)}`}
      value={chosen.includes(category)}
      onValueChange={toggle}
      testID={`phone-data-health-${category}`}
    />
  );
}

function AddRow({ on, onChange }: { on: boolean; onChange: Change }) {
  const { t } = useTranslation();
  const toggle = useCallback((next: boolean) => onChange({ addWithoutAsking: next }), [onChange]);
  return (
    <SettingsSwitch label={t("phoneData.addWithoutAsking")} value={on} onValueChange={toggle} />
  );
}

function RunRow({ on, onChange }: { on: boolean; onChange: Change }) {
  const { t } = useTranslation();
  const toggle = useCallback((next: boolean) => onChange({ runWithoutAsking: next }), [onChange]);
  return (
    <SettingsSwitch label={t("phoneData.runWithoutAsking")} value={on} onValueChange={toggle} />
  );
}

function RemoveRow<T>({
  item,
  label,
  hint,
  onRemove,
}: {
  item: T;
  label: string;
  hint?: string;
  onRemove: (item: T) => void;
}) {
  const { t } = useTranslation();
  const remove = useCallback(() => onRemove(item), [item, onRemove]);
  return (
    <SettingsAction
      label={label}
      {...(hint ? { hint } : {})}
      actionLabel={t("phoneData.remove")}
      onPress={remove}
    />
  );
}

function People() {
  const { t } = useTranslation();
  const allowed = useAllowed();
  const people = usePhoneDataStore((state) => state.people);
  const setPeople = usePhoneDataStore((state) => state.setPeople);
  const add = useCallback(() => {
    void allowed(async () => {
      const person = await pickPerson();
      if (person) {
        const now = usePhoneDataStore.getState().people;
        setPeople([...now.filter((entry) => entry.id !== person.id), person]);
      }
      return true;
    });
  }, [allowed, setPeople]);
  const remove = useCallback(
    (person: PickedPerson) =>
      setPeople(usePhoneDataStore.getState().people.filter((entry) => entry.id !== person.id)),
    [setPeople],
  );
  return (
    <SettingsCard testID="phone-data-people">
      <SettingsAction
        label={t("phoneData.people.title")}
        actionLabel={t("phoneData.people.add")}
        onPress={add}
      />
      {people.map((person) => (
        <RemoveRow key={person.id} item={person} label={person.name} onRemove={remove} />
      ))}
    </SettingsCard>
  );
}

function useInput() {
  const ref = useRef<SettingsInputHandle>(null);
  const [text, setText] = useState("");
  const clear = useCallback(() => {
    ref.current?.replaceText("");
    setText("");
  }, []);
  return { ref, text: text.trim(), setText, clear };
}

function Shortcuts() {
  const { t } = useTranslation();
  const shortcuts = usePhoneDataStore((state) => state.shortcuts);
  const setShortcuts = usePhoneDataStore((state) => state.setShortcuts);
  const name = useInput();
  const note = useInput();
  const add = useCallback(() => {
    if (!name.text) return;
    const others = usePhoneDataStore.getState().shortcuts.filter((s) => s.name !== name.text);
    setShortcuts([...others, { name: name.text, ...(note.text ? { note: note.text } : {}) }]);
    name.clear();
    note.clear();
  }, [name, note, setShortcuts]);
  const remove = useCallback(
    (shortcut: SavedShortcut) =>
      setShortcuts(
        usePhoneDataStore.getState().shortcuts.filter((entry) => entry.name !== shortcut.name),
      ),
    [setShortcuts],
  );
  return (
    <SettingsCard testID="phone-data-shortcuts">
      {shortcuts.map((shortcut) => (
        <RemoveRow
          key={shortcut.name}
          item={shortcut}
          label={shortcut.name}
          {...(shortcut.note ? { hint: shortcut.note } : {})}
          onRemove={remove}
        />
      ))}
      <SettingsInput
        ref={name.ref}
        label={t("phoneData.shortcuts.name")}
        onChangeText={name.setText}
      />
      <SettingsInput
        ref={note.ref}
        label={t("phoneData.shortcuts.note")}
        onChangeText={note.setText}
      />
      <SettingsAction
        label={t("phoneData.shortcuts.title")}
        actionLabel={t("phoneData.add")}
        onPress={add}
        disabled={!name.text}
      />
    </SettingsCard>
  );
}

function Places({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const allowed = useAllowed();
  const places = usePhoneDataStore((state) => state.places);
  const rules = usePhoneDataStore((state) => state.rules);
  const setPlaces = usePhoneDataStore((state) => state.setPlaces);
  const removeRule = usePhoneDataStore((state) => state.removeRule);
  const name = useInput();
  const [isPrivate, setPrivate] = useState(false);
  const save = useCallback(() => {
    if (!name.text) return;
    void allowed(async () => {
      if (!(await requestKindPermission("location"))) return false;
      const fix = await currentFix();
      setPlaces([
        ...usePhoneDataStore.getState().places,
        {
          id: `place-${Date.now().toString(36)}`,
          name: name.text,
          isPrivate,
          latitude: fix.latitude,
          longitude: fix.longitude,
          radius: DEFAULT_RADIUS_M,
        },
      ]);
      name.clear();
      setPrivate(false);
      return true;
    });
  }, [allowed, isPrivate, name, setPlaces]);
  const removePlace = useCallback(
    (place: SavedPlace) =>
      setPlaces(usePhoneDataStore.getState().places.filter((entry) => entry.id !== place.id)),
    [setPlaces],
  );
  const dropRule = useCallback((rule: PlaceRule) => removeRule(rule.id), [removeRule]);
  return (
    <>
      <SettingsCard testID="phone-data-places">
        {places.map((place) => (
          <RemoveRow
            key={place.id}
            item={place}
            label={place.name}
            {...(place.isPrivate ? { hint: t("phoneData.places.private") } : {})}
            onRemove={removePlace}
          />
        ))}
        <SettingsInput
          ref={name.ref}
          label={t("phoneData.places.name")}
          onChangeText={name.setText}
        />
        <SettingsSwitch
          label={t("phoneData.places.private")}
          hint={t("phoneData.places.privateHint")}
          value={isPrivate}
          onValueChange={setPrivate}
        />
        <SettingsAction
          label={t("phoneData.places.title")}
          actionLabel={t("phoneData.places.save")}
          onPress={save}
          disabled={!name.text}
        />
      </SettingsCard>
      {rules.some((rule) => rule.serverId === serverId) ? (
        <SettingsCard testID="phone-data-rules">
          <SettingsRow label={t("phoneData.places.rules")} />
          {rules
            .filter((rule) => rule.serverId === serverId)
            .map((rule) => (
              <RemoveRow
                key={rule.id}
                item={rule}
                label={rule.message}
                hint={`${t(`phoneData.places.${rule.event}`)} · ${
                  places.find((place) => place.id === rule.placeId)?.name ?? ""
                }`}
                onRemove={dropRule}
              />
            ))}
        </SettingsCard>
      ) : null}
    </>
  );
}

function AskScreen({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (next: Partial<PhoneDataSharing>) => void;
}) {
  const { t } = useTranslation();
  const set = useCallback((value: boolean) => onChange({ askAboutScreen: value }), [onChange]);
  if (!phoneDataSupport().shortcuts) return null;
  return (
    <SettingsCard>
      <SettingsSwitch
        label={t("phoneData.screen.title")}
        hint={t("phoneData.screen.hint")}
        value={on}
        onValueChange={set}
        testID="phone-data-ask-screen"
      />
    </SettingsCard>
  );
}

function Activity({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const activity = usePhoneDataStore((state) => state.activity);
  const mine = activity.filter((entry) => entry.serverId === serverId).slice(0, 8);
  if (mine.length === 0) return null;
  return (
    <SettingsCard testID="phone-data-activity">
      <SettingsRow label={t("phoneData.activity.title")} />
      {mine.map((entry) => (
        <SettingsRow
          key={`${entry.at}-${entry.op}`}
          label={t(`phoneData.kinds.${entry.op.split(".")[0]}`)}
          hint={[
            new Date(entry.at).toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            }),
            entry.agentTitle,
            t(`phoneData.activity.${entry.ok ? "answered" : "refused"}`),
          ]
            .filter(Boolean)
            .join(" · ")}
        />
      ))}
    </SettingsCard>
  );
}
