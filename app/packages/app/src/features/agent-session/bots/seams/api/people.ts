// Amble has one person: the Owner of the computers it connects to. Lists of people hold only them,
// and nobody signs in to a company.
import type {
  CompanySignIn,
  GetPersonResponse,
  ListPeopleParams,
  Person,
  PersonPage,
} from "../../upstream/base/mobile/src/api/generated/model";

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
