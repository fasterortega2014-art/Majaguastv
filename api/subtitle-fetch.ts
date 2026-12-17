import { handleSubtitleFetch } from '../server/subtitleService';
import type { MinimalApiRequest, MinimalApiResponse } from '../server/subtitleService';

export default async function handler(req: MinimalApiRequest, res: MinimalApiResponse) {
  await handleSubtitleFetch(req, res);
}
