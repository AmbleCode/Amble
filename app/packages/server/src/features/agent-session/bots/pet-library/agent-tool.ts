import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import { SONG_PET_MAX_SHEET_BYTES } from "@getpaseo/protocol/song-pets";
import { z } from "zod";
import { ensureValidJson } from "../../../../server/json-utils.js";
import {
  PaseoToolInputError,
  type PaseoToolDefinition,
} from "../../../../server/agent/tools/types.js";
import { resolveSendableSourceFile } from "../../../file-previews/file-transfer/index.js";
import { BotsPetsError, type BotsPetsService } from "./service.js";
import { isSheetGrid, readSheetSize } from "./sheet.js";

type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

/** The caller identity the pet tool acts for; resolved on every call. */
export interface BotsPetToolCaller {
  id: string;
  cwd?: string;
  labels?: Record<string, string>;
}

export interface BotsPetToolPort {
  pets: BotsPetsService;
  authorize(callerAgentId: string): Promise<boolean>;
  resolveCaller: () => BotsPetToolCaller | null | undefined;
}

export interface BotsPetToolScope {
  callerAgentId?: string;
  scope: "agent" | "top-level";
}

/** Owner-only `add_pet`: writes one validated sprite sheet into the host pet library. */
export function registerAddPetToolInScope(
  scope: BotsPetToolScope,
  port: BotsPetToolPort | undefined,
  registerTool: Register,
): void {
  if (!port?.pets || !(scope.callerAgentId || scope.scope === "agent")) return;
  const callerAgentId = scope.callerAgentId;
  const pets = port.pets;

  registerTool(
    "add_pet",
    {
      title: "Add pet",
      description:
        "Add an animated pet sprite sheet to the owner's pet library, so it appears under Your pets in the Bots mascot picker on every paired device. The file must be a PNG or WebP inside the current workspace or this computer's Downloads folder, 4 MiB or smaller, laid out as 8 columns by 9 rows (1536 x 1872) or 9 by 8 of 192 x 208 frames. Reusing the same id replaces that pet. Owner agents only; a Bot cannot change the library. You are responsible for the sheet's licence. This does not assign the pet to a Bot: use set_bot_pet, or the owner picks it in the mascot picker.",
      inputSchema: {
        path: z
          .string()
          .min(1)
          .max(4096)
          .describe("Workspace-relative or absolute path to the sprite sheet image."),
        name: z.string().trim().min(1).max(40).describe("Display name, up to 40 characters."),
        id: z
          .string()
          .regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/)
          .optional()
          .describe("Stable id, letters, digits and hyphens. Omit for a new pet."),
      },
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Handler inputs are schema-validated by the tool catalog.
    async (input: any) => {
      if (!callerAgentId) throw new Error("SONG_PETS_DENIED");
      const caller = port.resolveCaller();
      if (caller?.id !== callerAgentId || !caller.cwd) throw new Error("SONG_PETS_DENIED");
      if (readSongAgentDescriptor(caller.labels) || !(await port.authorize(callerAgentId)))
        throw new Error("SONG_PETS_DENIED");
      const { resolved, info } = await resolveSendableSourceFile(caller.cwd, input.path);
      if (info.size > SONG_PET_MAX_SHEET_BYTES)
        throw new PaseoToolInputError("A pet sheet must be 4 MiB or smaller.");
      const lower = resolved.toLowerCase();
      const mime = lower.endsWith(".png")
        ? "image/png"
        : lower.endsWith(".webp")
          ? "image/webp"
          : null;
      if (!mime) throw new PaseoToolInputError("A pet sheet must be a .png or .webp file.");
      const bytes = await readFile(resolved);
      const size = readSheetSize(bytes, mime);
      if (!size || !isSheetGrid(size.width, size.height))
        throw new PaseoToolInputError(
          "The image is not a pet sheet: use 8 columns by 9 rows (1536 x 1872) or 9 by 8 of 192 x 208 frames, in the file's real format.",
        );
      try {
        const result = await pets.execute(
          { actor: "owner", current: () => true },
          {
            action: "put",
            id: input.id ?? randomUUID(),
            name: input.name,
            mime,
            width: size.width,
            height: size.height,
            createdAt: Date.now(),
            data: bytes.toString("base64"),
          },
        );
        return { content: [], structuredContent: ensureValidJson(result) };
      } catch (error) {
        if (error instanceof BotsPetsError) throw new Error(error.code, { cause: error });
        throw error;
      }
    },
  );
}
