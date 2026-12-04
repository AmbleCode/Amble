// Amble has one person: the Owner of the computers it connects to. Lists of people hold only them,
// and nobody signs in to a company.
import type {
  CompanySignIn,
  GetPersonResponse,
  ListPeopleParams,
  Person,
  PersonPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export const OWNER: Person = {
  id: "me",
  email: "",
  name: null,
  image: null,
  role: "owner",
  needsName: false,
  onboarding: null,
  providers: [],
  lastSignedInAt: null,
  revoked: false,
  configuredAdmin: true,
};

export async function getPerson(
  _organizationId: string,
  _personId: string,
): Promise<GetPersonResponse> {
  return { person: OWNER, ambleVersion: null };
}

export async function listPeople(
  _organizationId: string,
  _params?: ListPeopleParams,
): Promise<PersonPage> {
  return { people: [OWNER], nextCursor: null };
}

export async function getCompanySignIn(
  _organizationId: string,
  _personId: string,
): Promise<CompanySignIn> {
  return { required: false, met: true, providers: [] };
}

// The Owner is the person who runs the computer; nothing about them is changed from here.
export const updatePerson = declined("Changing your profile here");
export const revokePersonAccess = declined("People");
export const restorePersonAccess = declined("People");
export const advanceOnboarding = declined("Onboarding");
export const completeOnboarding = declined("Onboarding");
export const acceptServiceTerms = declined("Service terms");
export const updateStandingInstructions = declined("Standing instructions here");
export const updatePreferences = declined("Preferences here");
export const createCompanySignInTicket = declined("Company sign-in");
export const requestAccountDeletion = declined("Account deletion");
export const cancelAccountDeletion = declined("Account deletion");
