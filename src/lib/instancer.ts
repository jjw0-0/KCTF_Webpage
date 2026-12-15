// Checked
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

const instanceSchema = z.object({
  token: z.string().min(1),
  access_token: z.string().min(1),
  url: z.string().url(),
  expires_at: z.string().datetime(),
});

const deploymentSchema = z.object({
  slug: z.string(),
  mode: z.enum(['compose', 'dockerfile']),
  status: z.enum(['QUEUED', 'BUILDING', 'READY', 'FAILED']),
  sourceHash: z.string(),
  error: z.string().nullable().optional(),
  log: z.string().optional(),
  updatedAt: z.string().datetime(),
});

export type RemoteDeployment = z.infer<typeof deploymentSchema>;

function instancerHeaders() {
  return { Authorization: `Bearer ${process.env.INSTANCER_TOKEN}` };
}

async function parseError(response: Response, fallback: string) {
  const body = await response.json().catch(() => ({})) as { error?: unknown };
  return typeof body.error === 'string' ? body.error : fallback;
}

export async function uploadRemoteDeployment(slug: string, file: { stream: Readable; size: bigint }, entryPort: number, usesCompose: boolean, connectionType: 'HTTP' | 'TCP') {
  const boundary = `kctf-${randomUUID()}`;
  const fields = { entryPort: String(entryPort), mode: usesCompose ? 'compose' : 'dockerfile', protocol: connectionType === 'TCP' ? 'tcp' : 'http' };
  const head = Buffer.from(Object.entries(fields).map(([name, value]) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`).join('')
    + `--${boundary}\r\nContent-Disposition: form-data; name="bundle"; filename="deployment.zip"\r\nContent-Type: application/zip\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  async function* multipartBody() { yield head; for await (const chunk of file.stream) yield chunk; yield tail; }
  const response = await fetch(`${process.env.INSTANCER_URL}/api/instancer/deployments/${encodeURIComponent(slug)}`, {
    method: 'POST', headers: { ...instancerHeaders(), 'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': String(BigInt(head.length + tail.length) + file.size) },
    body: Readable.from(multipartBody()) as unknown as BodyInit, duplex: 'half',
    signal: AbortSignal.timeout(60_000),
  } as RequestInit & { duplex: 'half' });
  if (!response.ok) throw new Error(await parseError(response, '배포 ZIP을 등록하지 못했습니다.'));
  const body = await response.json();
  return deploymentSchema.parse(body.deployment);
}

export async function getRemoteDeployment(slug: string) {
  const response = await fetch(`${process.env.INSTANCER_URL}/api/instancer/deployments/${encodeURIComponent(slug)}`, {
    headers: instancerHeaders(),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(await parseError(response, '배포 상태를 확인하지 못했습니다.'));
  const body = await response.json();
  return deploymentSchema.parse(body.deployment);
}

export async function deleteRemoteDeployment(slug: string) {
  const response = await fetch(`${process.env.INSTANCER_URL}/api/instancer/deployments/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    headers: instancerHeaders(),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok && response.status !== 404) throw new Error(await parseError(response, '배포를 삭제하지 못했습니다.'));
}

export async function createRemoteInstance(slug: string, ownerId: string, flag?: string) {
  const response = await fetch(`${process.env.INSTANCER_URL}/api/instancer/create`, {
    method: 'POST',
    headers: {
      ...instancerHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ slug, owner_id: ownerId, flag }),
    signal: AbortSignal.timeout(45_000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : '인스턴스 발급에 실패했습니다.');
  return instanceSchema.parse(body);
}

export async function destroyRemoteInstance(token: string) {
  const response = await fetch(`${process.env.INSTANCER_URL}/api/instancer/destroy/${encodeURIComponent(token)}`, {
    method: 'DELETE',
    headers: instancerHeaders(),
    signal: AbortSignal.timeout(70_000),
  });
  if (!response.ok && response.status !== 404) throw new Error('인스턴스 종료에 실패했습니다.');
}

export type InstanceAccessLog = {
  timestamp: string;
  instanceToken: string;
  challengeSlug: string;
  ownerId: string;
  hostPort: number;
  protocol: string;
  ip: string;
  method?: string;
  path?: string;
  query?: Record<string, unknown>;
  params?: unknown;
  status: number;
  userAgent?: string;
  durationMs?: number;
};

export async function getRemoteInstanceLogs(): Promise<InstanceAccessLog[]> {
  const response = await fetch(`${process.env.INSTANCER_URL}/api/instancer/logs`, {
    headers: instancerHeaders(),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return [];
  const body = await response.json().catch(() => ({ logs: [] })) as { logs?: InstanceAccessLog[] };
  return Array.isArray(body.logs) ? body.logs : [];
}

