import { z } from "zod";
import {
  OwnerManagementRequestSchema,
  OwnerManagementResponseSchema,
  type OwnerManagementResponse,
} from "@getpaseo/protocol/remote-access";
import type { EnrollmentRecord } from "./enrollment-client";

type Request = z.infer<typeof OwnerManagementRequestSchema>;
type WithoutAuthority<T> = T extends Request
  ? Omit<
      T,
      "type" | "credential" | "accessToken" | "includePairingFacts" | "includePermissions"
    > & {
      serverId: string;
    } & (T extends { action: "list" }
        ? { includePairingFacts?: true; includePermissions?: true }
        : unknown)
  : never;
export type OwnerHostManagementInput = WithoutAuthority<Request>;
export type OwnerManagementAuthorization = () => Promise<{
  accessToken?: string;
  current(): boolean;
}>;

/** Reuse the host's account-verified management wire; never replay a mutation. */
export function createOwnerHostManager(deps: {
  read(serverId: string): Promise<EnrollmentRecord>;
  request(record: EnrollmentRecord, input: Request): Promise<unknown>;
}) {
  return async (
    input: OwnerHostManagementInput,
    authorize: OwnerManagementAuthorization,
  ): Promise<OwnerManagementResponse> => {
    const authority = await authorize();
    const record = await deps.read(input.serverId);
    const assertCurrent = async () => {
      const current = await deps.read(input.serverId);
      if (
        !authority.current() ||
        current.credential !== record.credential ||
        current.principalId !== record.principalId ||
        JSON.stringify(current.offer) !== JSON.stringify(record.offer)
      )
        throw new Error("OWNER_ACCOUNT_DENIED");
    };
    await assertCurrent();
    const { serverId, ...action } = input;
    if (record.offer.serverId !== serverId || !record.permissions.includes("access.manage"))
      throw new Error("OWNER_ACCOUNT_DENIED");
    const request = OwnerManagementRequestSchema.parse({
      ...action,
      type: "lyre.owner.manage",
      credential: record.credential,
      ...(authority.accessToken ? { accessToken: authority.accessToken } : {}),
    });
    const legacyList = (): Request =>
      OwnerManagementRequestSchema.parse({
        type: "lyre.owner.manage",
        action: "list",
        credential: request.credential,
        ...("accessToken" in request && request.accessToken
          ? { accessToken: request.accessToken }
          : {}),
      });
    let raw: unknown;
    try {
      raw = await deps.request(record, request);
    } catch (error) {
      if (
        request.action !== "list" ||
        (!request.includePairingFacts && !request.includePermissions)
      )
        throw error;
      // COMPAT(paired-facts-list): same read-only fallback as the desktop adapter.
      await assertCurrent();
      raw = await deps.request(record, legacyList());
    }
    if (
      request.action === "list" &&
      (request.includePairingFacts || request.includePermissions) &&
      raw &&
      typeof raw === "object" &&
      (raw as { type?: unknown; code?: unknown }).type === "lyre.identity.denied" &&
      (raw as { code?: unknown }).code === "OWNER_ADMISSION_DENIED"
    ) {
      await assertCurrent();
      raw = await deps.request(record, legacyList());
    }
    await assertCurrent();
    const response = OwnerManagementResponseSchema.parse(raw);
    if (
      response.action !== input.action ||
      (response.action === "list" && response.serverId !== serverId) ||
      (response.action === "approve" && response.invitation.offer.serverId !== serverId) ||
      (response.action === "approve" &&
        response.invitation.offer.daemonPublicKeyB64 !== record.offer.daemonPublicKeyB64)
    )
      throw new Error("OWNER_ACCOUNT_DENIED");
    return response;
  };
}
