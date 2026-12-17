import {
  handleTikTokLiveRequest,
  type MinimalApiRequest,
  type MinimalApiResponse,
} from '../server/tiktokResolver.ts';

export default async function handler(
  req: MinimalApiRequest,
  res: MinimalApiResponse
): Promise<void> {
  await handleTikTokLiveRequest(req, res);
}
