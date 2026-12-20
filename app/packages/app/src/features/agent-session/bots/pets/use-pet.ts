import { useEffect, useMemo } from "react";
import { customIdOfChoice, toEntry, uniqueBySlug } from "./custom-pets";
import type { BotPetEntry } from "@getpaseo/protocol/bot-pets";
import { useCustomPetsStore } from "./custom-pets-store";
import { useHostPetsStore } from "./host-pets";
import { petForChoice, petSlugOfChoice, type PetEntry } from "./petdex";

/** Whether a saved look names a pet (catalog or imported) rather than a ball or legacy character id. */
export function isPetChoice(choice: string | undefined): boolean {
  return petSlugOfChoice(choice) !== null || customIdOfChoice(choice) !== null;
}

/** Pets held by the person's computers that this device does not hold itself, with fetched sheets. */
function useHostOnlyPets(fetchAll: boolean, wanted?: string | null): readonly PetEntry[] {
  const hosts = useHostPetsStore((s) => s.hosts);
  const sheets = useHostPetsStore((s) => s.sheets);
  const local = useCustomPetsStore((s) => s.pets);
  const hostEntries = useMemo(() => {
    const seen = new Map<string, BotPetEntry>();
    for (const host of Object.values(hosts))
      for (const pet of host.entries) if (!seen.has(pet.id)) seen.set(pet.id, pet);
    const here = new Set(local.map((pet) => pet.id));
    return [...seen.values()]
      .filter((pet) => !here.has(pet.id))
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [hosts, local]);
  useEffect(() => {
    // Sheets are fetched one at a time and once per revision; a picker asks for all, a bot for its own.
    void (async () => {
      for (const pet of hostEntries) {
        if (fetchAll || pet.id === wanted) await useHostPetsStore.getState().ensureSheet(pet.id);
      }
    })();
  }, [hostEntries, fetchAll, wanted]);
  return useMemo(
    () =>
      hostEntries.flatMap((pet) =>
        sheets[pet.id]?.revision === pet.revision ? [toEntry(pet, sheets[pet.id].url)] : [],
      ),
    [hostEntries, sheets],
  );
}

function useLocalPets(): readonly PetEntry[] {
  const pets = useCustomPetsStore((s) => s.pets);
  const urls = useCustomPetsStore((s) => s.urls);
  useEffect(() => {
    void useCustomPetsStore.getState().load();
  }, []);
  return useMemo(
    () => pets.flatMap((record) => (urls[record.id] ? [toEntry(record, urls[record.id])] : [])),
    [pets, urls],
  );
}

/**
 * The imported pets this person can use: the ones on this device plus the ones their computers
 * hold, in the order they were added. Reads storage once and fetches host sheets as needed.
 */
export function useCustomPets(): readonly PetEntry[] {
  const local = useLocalPets();
  const remote = useHostOnlyPets(true);
  return useMemo(() => uniqueBySlug([...local, ...remote]), [local, remote]);
}

/**
 * The pet a saved choice names: from the licence-confirmed catalog, or one this person imported
 * (here or on one of their computers). Null for built-in characters, an unknown slug, or an
 * imported pet that no reachable computer or this device has.
 */
export function usePet(choice: string | undefined): PetEntry | null {
  const customId = customIdOfChoice(choice);
  const local = useLocalPets();
  const remote = useHostOnlyPets(false, customId);
  return useMemo(() => {
    if (customId) return [...local, ...remote].find((pet) => pet.slug === customId) ?? null;
    return petForChoice(choice);
  }, [choice, customId, local, remote]);
}

/** Removes an imported pet from this device and from every computer that holds it. */
export async function removeImportedPet(id: string): Promise<void> {
  await useCustomPetsStore.getState().remove(id);
  await useHostPetsStore.getState().removeEverywhere(id);
}
