import { describe, expect, it } from "vitest";
import {
  CloudWorkspaceCreateSchema,
  type CloudComputer,
} from "@getpaseo/protocol/cloud-workspaces";
import { restoreCreateInput } from "./restore-section";

const source = {
  id: "c1",
  name: "Dev",
  projectId: "p1",
  region: "ord",
  sizeId: "small",
  storageGiB: 20,
} as CloudComputer;

describe("restore into a new computer", () => {
  it("builds a create input the protocol accepts, naming the source and snapshot", () => {
    const input = restoreCreateInput(source, "snap-1");
    expect(CloudWorkspaceCreateSchema.safeParse(input).success).toBe(true);
    expect(input.restoreFrom).toEqual({ computerId: "c1", snapshotId: "snap-1" });
    expect(input.region).toBe("ord");
    expect(input.storageGiB).toBe(20);
  });
});
