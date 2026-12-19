import { handleSubtitleTranslate } from '../server/subtitleService.ts';
import type { MinimalApiRequest, MinimalApiResponse } from '../server/subtitleService.ts';

export default async function handler(req: MinimalApiRequest, res: MinimalApiResponse) {
  await handleSubtitleTranslate(req, res);
}
