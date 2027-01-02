import { describe, expect, it } from "vitest";
import { localAddressKind, replaceLocalAddresses } from "./local-address";

const ownerPipe = String.raw`\\.\pipe\paseo-owner-d14c9a9a864d2bd0d34eb577e54de992`;
const appPipe = String.raw`\\.\pipe\lyre-desktop-9e82ad276ab2ee93e52f15561fb34158`;
const label = (kind: string) => `<${kind}>`;

describe("local addresses", () => {
  it("recognizes the pipes and sockets Amble creates", () => {
    expect(localAddressKind(ownerPipe)).toBe("localOwner");
    expect(localAddressKind(appPipe)).toBe("localApp");
    expect(localAddressKind("/run/user/501/paseo/owner-a1b2.sock")).toBe("localOwner");
    expect(localAddressKind("/tmp/paseo-501/owner-a1b2.sock")).toBe("localOwner");
    expect(localAddressKind("/Users/mo/.lyre/daemon.sock")).toBe("localApp");
  });

  it("leaves a chosen address alone", () => {
    expect(localAddressKind(String.raw`\\.\pipe\my-host`)).toBeNull();
    expect(localAddressKind("/srv/host/daemon.sock")).toBeNull();
  });

  it("rewrites addresses inside error messages", () => {
    expect(replaceLocalAddresses(`connect ENOENT ${ownerPipe}`, label)).toBe(
      "connect ENOENT <localOwner>",
    );
    expect(replaceLocalAddresses(`Failed (pipe://${appPipe})`, label)).toBe("Failed (<localApp>)");
    expect(replaceLocalAddresses("paseo-owner://srv_1: closed", label)).toBe(
      "<localOwner>: closed",
    );
    expect(replaceLocalAddresses("connect ENOENT /srv/x.sock", label)).toBe(
      "connect ENOENT /srv/x.sock",
    );
  });
});
