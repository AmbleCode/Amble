// The models a Bot may run on. Amble chooses a Bot's model with its own model picker from the
// host's providers; the shared catalogue is not offered.
import type {
  GetModelCatalogueParams,
  ModelCatalogue,
} from "../../upstream/base/mobile/src/api/generated/model";
import { notAvailable } from "../errors";

export async function getModelCatalogue(
  _organizationId: string,
  _params?: GetModelCatalogueParams,
): Promise<ModelCatalogue> {
  throw notAvailable("The model catalogue");
}
