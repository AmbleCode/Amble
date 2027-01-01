// Permission templates for paired devices: two built in, the rest saved by the person.
import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

export interface AccessTemplate {
  id: string;
  name: string;
  permissions: string[];
  /** Undefined leaves the connected-accounts setting as it is. */
  connectedAccounts?: boolean;
  builtIn?: boolean;
}

export const FULL_ACCESS_TEMPLATE_ID = "builtin.full";
export const COLLABORATOR_TEMPLATE_ID = "builtin.collaborator";

/** Read projects, chats and files; change nothing and see no computer settings. */
export const COLLABORATOR_PERMISSIONS = ["workspace.read"];

export const BUILT_IN_TEMPLATES: readonly AccessTemplate[] = [
  {
    id: FULL_ACCESS_TEMPLATE_ID,
    name: "Full access",
    permissions: [...FULL_ACCESS_PERMISSIONS],
    connectedAccounts: true,
    builtIn: true,
  },
  {
    id: COLLABORATOR_TEMPLATE_ID,
    name: "Collaborator",
    permissions: COLLABORATOR_PERMISSIONS,
    connectedAccounts: false,
    builtIn: true,
  },
];

const SavedTemplatesSchema = z.strictObject({
  templates: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      permissions: z.array(z.string()),
      connectedAccounts: z.boolean().optional(),
    }),
  ),
});

interface AccessTemplatesState {
  templates: AccessTemplate[];
  add(input: { name: string; permissions: string[]; connectedAccounts?: boolean }): void;
  remove(id: string): void;
}

export const useAccessTemplates = create<AccessTemplatesState>()(
  persist(
    (set) => ({
      templates: [],
      add: ({ name, permissions, connectedAccounts }) =>
        set((state) => ({
          templates: [
            ...state.templates,
            {
              id: `custom.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
              name: name.trim(),
              permissions: [...permissions],
              ...(connectedAccounts === undefined ? {} : { connectedAccounts }),
            },
          ],
        })),
      remove: (id) => set((state) => ({ templates: state.templates.filter((t) => t.id !== id) })),
    }),
    {
      name: "access-templates",
      version: 1,
      storage: createValidatedPersistStorage(AsyncStorage, SavedTemplatesSchema),
      partialize: (state) => ({ templates: state.templates }),
    },
  ),
);

/** The id of the template whose permissions match exactly, if any. */
export function matchingTemplateId(
  templates: readonly AccessTemplate[],
  permissions: readonly string[],
): string | undefined {
  return templates.find(
    (item) =>
      item.permissions.length === permissions.length &&
      item.permissions.every((permission) => permissions.includes(permission)),
  )?.id;
}
