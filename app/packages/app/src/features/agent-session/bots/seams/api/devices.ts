// The person's signed-in phones: Amble pairs computers its own way, so this list is empty.
import type {
  DevicePage,
  ListDevicesParams,
} from "../../upstream/base/mobile/src/api/generated/model";

export async function listDevices(
  _organizationId: string,
  _personId: string,
  _params?: ListDevicesParams,
): Promise<DevicePage> {
  return { devices: [], nextCursor: null };
}
