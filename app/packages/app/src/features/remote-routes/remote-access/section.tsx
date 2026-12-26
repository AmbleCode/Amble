import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { parseOwnerInvitation } from "@getpaseo/protocol/connection-offer";
import { OwnerInvitationQr } from "./owner-invitation-qr";
import { getOwnerEnrollmentClient } from "./client";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { getDesktopHost } from "@/desktop/host";
import { useHostMutations } from "@/runtime/host-runtime";
import { permissionName } from "@/devices/permission-names";

const sectionStyle = { gap: 12 };
const hostStyle = { gap: 10 };

function RevokeOwnerButton({
  id,
  label,
  busy,
  revoke,
}: {
  id: string;
  label: string;
  busy: boolean;
  revoke: (id: string) => void;
}) {
  const onPress = useCallback(() => revoke(id), [revoke, id]);
  return (
    <Button disabled={busy} onPress={onPress}>
      Revoke owner {label}
    </Button>
  );
}

export function RemoteOwnerSection({ serverId = "" }: { serverId?: string }) {
  const { t } = useTranslation();
  const bridge = getDesktopHost()?.remoteOwner;
  const enrollmentClient = getOwnerEnrollmentClient();
  const mutations = useHostMutations();
  const [host, setHost] = useState<Awaited<
    ReturnType<NonNullable<typeof bridge>["hostState"]>
  > | null>(null);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const invitationInput = useRef<EditingTextInputHandle>(null);
  const [label, setLabel] = useState("");
  const [invitation, setInvitation] = useState("");
  const [issued, setIssued] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const current = ++generation.current;
    inFlight.current = false;
    setBusy(false);
    setHost(null);
    setIssued("");
    void bridge
      ?.hostState()
      .then((value) => {
        if (generation.current === current) setHost(value);
        return undefined;
      })
      .catch(() => {
        if (generation.current === current) setStatus("OWNER_LOCAL_HOST_UNAVAILABLE");
      });
    return () => {
      generation.current = current + 1;
    };
  }, [bridge, serverId]);
  const run = useCallback(
    async (action: (publish: (update: () => void) => void) => Promise<void>) => {
      if (inFlight.current) return;
      inFlight.current = true;
      const current = generation.current;
      const publish = (update: () => void) => {
        if (generation.current === current) update();
      };
      setBusy(true);
      setStatus("");
      try {
        await action(publish);
      } catch (error) {
        publish(() =>
          setStatus(
            error instanceof Error && error.message === "OWNER_ENROLLMENT_UNSAVED_FILES"
              ? "Save or discard this host's unsaved file edits before accepting another invitation."
              : "OWNER_CONNECTION_DENIED_REPAIR_REQUIRED",
          ),
        );
      } finally {
        publish(() => {
          inFlight.current = false;
          setBusy(false);
        });
      }
    },
    [],
  );
  const approveOwner = useCallback(() => {
    if (!bridge || !host) return;
    void run(async (publish) => {
      const offer = await bridge.approve({ label: label.trim(), permissions: host.permissions });
      publish(() => {
        setIssued(JSON.stringify(offer));
        setStatus("Full Access invitation created; expires in five minutes.");
      });
    });
  }, [run, bridge, host, label]);
  const copyInvitation = useCallback(() => {
    void run(async (publish) => {
      await Clipboard.setStringAsync(issued);
      publish(() => setStatus("Full Access invitation copied"));
    });
  }, [run, issued]);
  const refreshOwners = useCallback(() => {
    if (!bridge) return;
    void run(async (publish) => {
      const nextHost = await bridge.hostState();
      publish(() => setHost(nextHost));
    });
  }, [run, bridge]);
  const revokeOwner = useCallback(
    (id: string) => {
      if (!bridge) return;
      void run(async (publish) => {
        await bridge.revoke({ principalId: id });
        const nextHost = await bridge.hostState();
        publish(() => setHost(nextHost));
      });
    },
    [run, bridge],
  );
  const acceptInvitation = useCallback(() => {
    if (!enrollmentClient) return;
    void run(async (publish) => {
      const parsed = parseOwnerInvitation(invitation);
      await mutations.enrollHost({
        invitation: parsed,
        enroll: () => enrollmentClient.enroll(parsed),
      });
      publish(() => {
        invitationInput.current?.replaceText("");
        setInvitation("");
        setStatus("Trusted host saved. Select it from the host list.");
      });
    });
  }, [run, enrollmentClient, invitation, mutations]);
  if (!enrollmentClient)
    return (
      <Text>
        Full Access pairing requires an updated desktop client. Existing invitations must be
        replaced.
      </Text>
    );
  return (
    <View testID="remote-owner-section" style={sectionStyle}>
      <Text>Trusted Full Access</Text>
      <Text>
        A trusted connection can access all projects, agents, files, terminals and host settings,
        and execute code. This grants full access to this host.
      </Text>
      {bridge && host && (!serverId || host.serverId === serverId) && (
        <View style={hostStyle}>
          <Text>
            Permissions granted:{" "}
            {[...new Set(host.permissions)]
              .map((permission) => permissionName(permission, t))
              .join(", ")}
          </Text>
          <FormTextInput
            accessibilityLabel="Full Access device name"
            maxLength={80}
            editable={!busy}
            placeholder="Full Access device name"
            initialValue={label}
            onChangeText={setLabel}
          />
          <Button disabled={busy || !label.trim()} onPress={approveOwner}>
            Approve Full Access
          </Button>
          {issued && <OwnerInvitationQr invitation={issued} />}
          {issued && (
            <Button disabled={busy} onPress={copyInvitation}>
              Copy Full Access invitation
            </Button>
          )}
          <Button disabled={busy} onPress={refreshOwners}>
            Refresh trusted Full Access devices
          </Button>
          {host.principals.map((p) => (
            <RevokeOwnerButton
              key={p.id}
              id={p.id}
              label={p.label}
              busy={busy}
              revoke={revokeOwner}
            />
          ))}
        </View>
      )}
      <FormTextInput
        accessibilityLabel="Full Access invitation"
        ref={invitationInput}
        maxLength={4096}
        editable={!busy}
        placeholder="Paste Full Access invitation"
        initialValue={invitation}
        onChangeText={setInvitation}
      />
      <Button disabled={busy || !invitation.trim()} onPress={acceptInvitation}>
        Accept full host invitation
      </Button>
      <Text testID="remote-owner-status">{status}</Text>
    </View>
  );
}
