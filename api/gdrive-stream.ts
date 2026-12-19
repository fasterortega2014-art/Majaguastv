import { handleGoogleDriveStream } from '../server/gdriveService.ts';
import type { MinimalApiRequest, MinimalApiResponse } from '../server/gdriveService.ts';

export default async function handler(req: MinimalApiRequest, res: MinimalApiResponse) {
  await handleGoogleDriveStream(req, res);
}
