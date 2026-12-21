import {
  handleFootballResolve,
  type FootballApiRequest,
  type FootballApiResponse,
} from '../server/footballEmbedService.ts';

export default async function handler(
  req: FootballApiRequest,
  res: FootballApiResponse
): Promise<void> {
  await handleFootballResolve(req, res);
}
