// What a deployment offers, for the one person Amble serves: a personal edition with no sign-in,
// no organization rules and nothing locked down. What a host can do is still the host's answer.
import type { AppsSetting, Deployment } from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export const PERSONAL_DEPLOYMENT: Deployment = {
  edition: "personal",
  localEvaluation: false,
  generativeUi: true,
  selfHostBanner: false,
  transcription: false,
  voice: false,
  durableHistory: true,
  authProviders: [],
  ssoConfigured: false,
  ssoRequired: false,
  builtInBots: false,
  isolatedBots: false,
  botComputers: false,
};

export async function getDeployment(_organizationId: string): Promise<Deployment> {
  return PERSONAL_DEPLOYMENT;
}

export async function getAppsSetting(_organizationId: string): Promise<AppsSetting> {
  return { lockedDown: false };
}

export const updateOrganizationSettings = declined("Organization settings");
export const stopInactiveComputers = declined("Organization settings");
export const updateAppsSetting = declined("Organization settings");
export const updateWindowsAllowlist = declined("Organization settings");
export const checkSetup = declined("Organization settings");
export const updateArtifactCollaborationSetting = declined("Organization settings");
