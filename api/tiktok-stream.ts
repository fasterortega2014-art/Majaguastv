import {
  handleTikTokStreamProxy,
  type MinimalApiRequest,
  type MinimalApiResponse,
} from '../server/tiktokResolver.ts';

export default async function handler(
  req: MinimalApiRequest,
  res: MinimalApiResponse
): Promise<void> {
  await handleTikTokStreamProxy(req, res);
}
