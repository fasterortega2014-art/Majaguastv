import { handleApkDownload } from '../server/apkDownloadService.ts';
import type { ApkApiRequest, ApkApiResponse } from '../server/apkDownloadService.ts';

export default async function handler(req: ApkApiRequest, res: ApkApiResponse) {
  await handleApkDownload(req, res);
}
