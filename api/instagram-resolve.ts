import {
  handleInstagramResolve,
  type InstagramApiRequest,
  type InstagramApiResponse,
} from '../server/instagramService.ts';

export default async function handler(
  req: InstagramApiRequest,
  res: InstagramApiResponse
): Promise<void> {
  await handleInstagramResolve(req, res);
}
