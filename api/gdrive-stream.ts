import { handleGoogleDriveStream } from '../server/gdriveService';
import type { MinimalApiRequest, MinimalApiResponse } from '../server/subtitleService';

export default async function handler(req: MinimalApiRequest, res: MinimalApiResponse) {
  await handleGoogleDriveStream(req, res);
}
