import {
  handlePlutoStream,
  type PlutoApiRequest,
  type PlutoApiResponse,
} from '../server/plutoService.ts';

export default async function handler(
  req: PlutoApiRequest,
  res: PlutoApiResponse
): Promise<void> {
  await handlePlutoStream(req, res);
}
