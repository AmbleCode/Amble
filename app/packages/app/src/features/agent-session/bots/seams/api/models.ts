// The models a Bot may run on. Amble chooses a Bot's model with its own model picker from the
// host's providers; the shared catalogue is not offered.
import type {
  GetModelCatalogueParams,
  ModelCatalogue,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined, notAvailable } from "../errors";

export async function getModelCatalogue(
  _organizationId: string,
  _params?: GetModelCatalogueParams,
): Promise<ModelCatalogue> {
  throw notAvailable("The model catalogue");
}

// A Bot's model is chosen with Amble's model picker; AI accounts are set up in Amble's settings.
export const replaceModelChoice = declined("Choosing a model here (use Amble's model picker)");
export const replaceAiConnection = declined("AI accounts here");
export const deleteAiConnection = declined("AI accounts here");
export const replacePersonalAiConnection = declined("AI accounts here");
export const deletePersonalAiConnection = declined("AI accounts here");
export const startPersonalAiSignIn = declined("AI accounts here");
export const finishPersonalAiSignIn = declined("AI accounts here");
export const connectAiConnection = declined("AI accounts here");
export const removeAiConnection = declined("AI accounts here");
export const makeAiConnectionDefault = declined("AI accounts here");
export const startAiSignIn = declined("AI accounts here");
export const finishAiSignIn = declined("AI accounts here");
export const connectPersonalAiConnection = declined("AI accounts here");
export const removePersonalAiConnection = declined("AI accounts here");
export const makePersonalAiConnectionDefault = declined("AI accounts here");
