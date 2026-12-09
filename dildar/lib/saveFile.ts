/**
 * Saves bytes to the device (iPhone app): opens the system share sheet on a
 * temporary file, where "Save Image" / "Save Video" / "Save to Files" are offered.
 * Nothing reaches the camera roll unless the user picks it there.
 */
import { Share } from 'react-native';
import { writeTempFile } from './media';

export async function saveBytesToDevice(bytes: Uint8Array, name: string, _mime: string): Promise<boolean> {
  try {
    const ext = name.split('.').pop() ?? 'jpg';
    const uri = await writeTempFile(bytes, ext);
    const r = await Share.share({ url: uri });
    return r.action !== Share.dismissedAction;
  } catch {
    return false;
  }
}
