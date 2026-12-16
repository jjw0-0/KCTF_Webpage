// Checked
import type { NextApiRequest, NextApiResponse } from 'next';
import { auth } from '@/auth';
import {
  formatActor,
  isSensitivePathProbe,
  recordServerLog,
} from '@/lib/admin-logs';

export default async function handleUnmatchedApi(req: NextApiRequest, res: NextApiResponse) {
  const session = await auth(req, res);
  const unmatched = Array.isArray(req.query.unmatched) ? req.query.unmatched : [];
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(',') : value);
  const request = new Request(new URL(req.url ?? '/', 'http://localhost'), { method: req.method, headers });
  const rawPath = '/api/' + unmatched.join('/');
  const actor = session?.user
    ? formatActor({
        id: session.user.id,
        username: session.user.username,
        email: session.user.email,
      })
    : 'anonymous';
  const sensitive = isSensitivePathProbe(rawPath);

  recordServerLog({
    level: sensitive ? 'ERROR' : 'WARN',
    source: 'HTTP',
    action: 'API_NOT_FOUND_PROBE',
    actor,
    actorId: session?.user?.id,
    request,
    statusCode: 404,
    message: `존재하지 않는 API 엔드포인트 접근 시도 (404): ${actor} → ${request.method} ${rawPath}`,
    params: {
      targetPath: rawPath,
      method: request.method,
      user: session?.user
        ? {
            id: session.user.id,
            username: session.user.username,
            email: session.user.email,
            role: session.user.role,
          }
        : 'anonymous',
    },
  });

  res.status(404).json({ error: 'Not Found' });
}

