import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { MAX_PLACES, MAX_RULES, type PlaceRule, type SavedPlace } from "./places";
import { NOTHING_SHARED, type PhoneDataSharing } from "./settings";
import type { SavedShortcut } from "./executor";

export const MAX_SHORTCUTS = 50;
export const MAX_PEOPLE = 200;
const MAX_ACTIVITY = 30;

/** Someone the person picked from their contacts. Only these are ever shared. */
export interface PickedPerson {
  id: string;
  name: string;
}

/** What was asked and how it went. Never the data itself. */
export interface PhoneDataActivity {
  at: number;
  serverId: string;
  op: string;
  agentTitle?: string;
  ok: boolean;
}

interface PhoneDataState {
  sharing: Record<string, PhoneDataSharing>;
  /** Computers where the add-on is installed but not running: nothing is shared with them. */
  suspended: Record<string, boolean>;
  /** Whether the system was asked to watch places, so it can be told to stop. */
  watching: boolean;
  people: PickedPerson[];
  shortcuts: SavedShortcut[];
  places: SavedPlace[];
  rules: PlaceRule[];
  activity: PhoneDataActivity[];
  setSharing(serverId: string, change: Partial<PhoneDataSharing>): void;
  setSuspended(serverId: string, suspended: boolean): void;
  setWatching(watching: boolean): void;
  /** Drops everything shared with one computer: the add-on is gone from it. */
  forgetComputer(serverId: string): void;
  setPeople(people: PickedPerson[]): void;
  setShortcuts(shortcuts: SavedShortcut[]): void;
  setPlaces(places: SavedPlace[]): void;
  addRule(rule: PlaceRule): void;
  removeRule(id: string): void;
  note(entry: PhoneDataActivity): void;
}

export const usePhoneDataStore = create<PhoneDataState>()(
  persist(
    (set) => ({
      sharing: {},
      suspended: {},
      watching: false,
      people: [],
      shortcuts: [],
      places: [],
      rules: [],
      activity: [],
      setSharing: (serverId, change) =>
        set((state) => ({
          sharing: {
            ...state.sharing,
            [serverId]: { ...NOTHING_SHARED, ...state.sharing[serverId], ...change },
          },
        })),
      setSuspended: (serverId, suspended) =>
        set((state) =>
          Boolean(state.suspended[serverId]) === suspended
            ? state
            : { suspended: { ...state.suspended, [serverId]: suspended } },
        ),
      setWatching: (watching) => set({ watching }),
      forgetComputer: (serverId) =>
        set((state) => {
          const { [serverId]: _sharing, ...sharing } = state.sharing;
          const { [serverId]: _suspended, ...suspended } = state.suspended;
          return {
            sharing,
            suspended,
            rules: state.rules.filter((rule) => rule.serverId !== serverId),
            activity: state.activity.filter((entry) => entry.serverId !== serverId),
          };
        }),
      setPeople: (people) => set({ people: people.slice(0, MAX_PEOPLE) }),
      setShortcuts: (shortcuts) => set({ shortcuts: shortcuts.slice(0, MAX_SHORTCUTS) }),
      setPlaces: (places) =>
        set((state) => {
          const kept = places.slice(0, MAX_PLACES);
          const ids = new Set(kept.map((place) => place.id));
          return { places: kept, rules: state.rules.filter((rule) => ids.has(rule.placeId)) };
        }),
      addRule: (rule) => set((state) => ({ rules: [...state.rules, rule].slice(-MAX_RULES) })),
      removeRule: (id) => set((state) => ({ rules: state.rules.filter((rule) => rule.id !== id) })),
      note: (entry) =>
        set((state) => ({ activity: [entry, ...state.activity].slice(0, MAX_ACTIVITY) })),
    }),
    {
      name: "phone-data",
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

export function sharingFor(serverId: string): PhoneDataSharing {
  const { sharing, suspended } = usePhoneDataStore.getState();
  return suspended[serverId] ? NOTHING_SHARED : { ...NOTHING_SHARED, ...sharing[serverId] };
}

/** "Ask about my screen" works only while some computer still runs the add-on. */
export function askScreenActive(): boolean {
  const { sharing, suspended } = usePhoneDataStore.getState();
  return Object.entries(sharing).some(
    ([id, grant]) => grant.askAboutScreen === true && !suspended[id],
  );
}
