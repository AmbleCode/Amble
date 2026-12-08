import { describe, expect, test } from "vitest";
import {
  OrganizationCommandSchema,
  OrganizationRequestSchema,
  OrganizationResponseSchema,
  organizationFailure,
} from "./account-organizations.js";

const id = "11111111-1111-4111-8111-111111111111";
const reply = {
  userId: id,
  organizations: [{ id, name: "Field", role: "owner" }],
  organization: {
    id,
    name: "Field",
    role: "owner",
    revision: 3,
    seats: { limit: 3, used: 2 },
    billedToMe: true,
    members: [{ userId: id, name: "Ada", role: "owner" }],
    // The account service writes timestamps with microseconds and a numeric offset.
    invites: [{ id, email: null, role: "member", expiresAt: "2026-12-15T08:00:00.123456+00:00" }],
  },
};

describe("account organizations", () => {
  test("accepts a service reply and ignores fields added later", () => {
    const parsed = OrganizationResponseSchema.parse({
      ...reply,
      added: true,
      organization: { ...reply.organization, added: true },
    });
    expect(parsed.organization?.invites[0]?.role).toBe("member");
    expect(parsed).not.toHaveProperty("added");
  });

  test("never lets an invitation make an owner", () => {
    const invite = {
      kind: "invite",
      orgId: id,
      revision: 0,
      inviteId: id,
      code: id,
      email: null,
    };
    expect(OrganizationCommandSchema.safeParse({ ...invite, role: "member" }).success).toBe(true);
    expect(OrganizationCommandSchema.safeParse({ ...invite, role: "owner" }).success).toBe(false);
  });

  test("refuses extra request fields", () => {
    expect(
      OrganizationRequestSchema.safeParse({
        userId: id,
        command: { kind: "list", orgId: null, grant: "desktop" },
      }).success,
    ).toBe(false);
  });

  test("keeps only known codes from a failure", () => {
    expect(organizationFailure(new Error("ORG_SEATS_FULL")).message).toBe("ORG_SEATS_FULL");
    expect(organizationFailure(new Error("relation does not exist")).message).toBe(
      "ORG_UNAVAILABLE",
    );
  });
});
