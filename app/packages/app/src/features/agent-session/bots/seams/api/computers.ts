// The computer a Bot works on. Amble shows it in its own computer pane, which watches and controls
// it through the host; a shared screen lists none and neither looks at nor drives a computer.
import type {
  ComputerPage,
  ListComputersParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listComputers(
  _organizationId: string,
  _params?: ListComputersParams,
): Promise<ComputerPage> {
  return { computers: [], isolation: "per-person", nextCursor: null };
}

const OWN_PANE = "The computer from this screen (use Amble's computer pane)";
export const getComputer = declined(OWN_PANE);
export const stopComputer = declined(OWN_PANE);
export const resetComputer = declined(OWN_PANE);
export const updateComputer = declined(OWN_PANE);
export const wakeComputer = declined(OWN_PANE);
export const getWorkspaceSnapshots = declined(OWN_PANE);
export const restoreComputer = declined(OWN_PANE);
export const getComputerScreenshot = declined(OWN_PANE);
export const getComputerScreenshotImage = declined(OWN_PANE);
export const getComputerPageFrame = declined(OWN_PANE);
export const readComputerPage = declined(OWN_PANE);
export const getComputerControl = declined(OWN_PANE);
export const requestComputerControl = declined(OWN_PANE);
export const takeComputerControl = declined(OWN_PANE);
export const releaseComputerControl = declined(OWN_PANE);
export const cancelComputerControl = declined(OWN_PANE);
export const requestComputerSecret = declined(OWN_PANE);
export const supplyComputerSecret = declined(OWN_PANE);
export const sendComputerHumanInput = declined(OWN_PANE);
export const snapshotComputer = declined(OWN_PANE);
export const navigateComputer = declined(OWN_PANE);
export const clickComputer = declined(OWN_PANE);
export const typeComputer = declined(OWN_PANE);
export const pressComputerKey = declined(OWN_PANE);
export const scrollComputer = declined(OWN_PANE);
export const runComputerCommand = declined(OWN_PANE);
export const listComputerFiles = declined(OWN_PANE);
export const readComputerFile = declined(OWN_PANE);
export const writeComputerFile = declined(OWN_PANE);
