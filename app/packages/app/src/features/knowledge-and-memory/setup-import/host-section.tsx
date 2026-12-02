import { SetupImportSection } from "./section";
import { useSetupImportHost } from "./use-host";
import type { SetupImportSeed } from "./model";

export function SetupImportHostSection({
  serverId,
  computerName,
  seed,
  open,
  onOpenChange,
}: {
  serverId: string;
  computerName: string;
  seed?: SetupImportSeed | null;
  open?: boolean;
  onOpenChange?(open: boolean): void;
}) {
  const { available, port, projects, client } = useSetupImportHost(serverId);
  return (
    <SetupImportSection
      serverId={serverId}
      scopeKey={serverId}
      computerName={computerName}
      projects={projects}
      port={port}
      available={available}
      authority={client}
      seed={seed}
      disclosure
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}
