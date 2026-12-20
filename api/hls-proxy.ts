import {
  handleHlsStreamProxy,
  type HlsProxyRequest,
  type HlsProxyResponse,
} from '../server/hlsProxyService.ts';

export default async function handler(
  req: HlsProxyRequest,
  res: HlsProxyResponse
): Promise<void> {
  await handleHlsStreamProxy(req, res);
}
