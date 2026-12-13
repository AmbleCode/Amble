// Interactive cards a Bot can show in a chat. Amble draws its own result cards in the chat, so the
// shared registry is empty and nothing is published, granted or called from here.
import type {
  ComponentPage,
  ListComponentsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listComponents(
  _organizationId: string,
  _params?: ListComponentsParams,
): Promise<ComponentPage> {
  return { components: [], nextCursor: null };
}

export const announceComponents = declined("Chat cards from this screen");
export const getComponent = declined("Chat cards from this screen");
export const deleteComponent = declined("Chat cards from this screen");
export const replaceComponentDraft = declined("Chat cards from this screen");
export const publishComponent = declined("Chat cards from this screen");
export const unpublishComponent = declined("Chat cards from this screen");
export const listComponentFunctions = declined("Chat cards from this screen");
export const grantComponentFunction = declined("Chat cards from this screen");
export const revokeComponentFunction = declined("Chat cards from this screen");
export const listBotComponents = declined("Chat cards from this screen");
export const allowBotComponent = declined("Chat cards from this screen");
export const withholdBotComponent = declined("Chat cards from this screen");
export const checkBotComponent = declined("Chat cards from this screen");
export const callComponentFunction = declined("Chat cards from this screen");
