import { nodeFileDownload } from '@/lib/node-file-download';
import type { NextApiRequest, NextApiResponse } from 'next';
export const config = { api: { bodyParser: false, responseLimit: false } };
export default function handler(request: NextApiRequest, response: NextApiResponse) {
  return nodeFileDownload(request, response, 'challenge');
}
