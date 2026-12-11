// Checked
export const MAX_AVATAR_BYTES = 10 * 1024 * 1024;
const MIB = 1024 * 1024;

export function challengeFileLimitMiB(value = process.env.KCTF_MAX_CHALLENGE_FILE_MIB): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 256 ? parsed : 100;
}

export const MAX_CHALLENGE_FILE_BYTES = challengeFileLimitMiB() * MIB;
export const MAX_CHALLENGE_IMAGE_BYTES = 10 * MIB;
export const MAX_DEPLOYMENT_FILE_BYTES = 50 * 1024 * 1024;

const AVATAR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function isValidAvatar(bytes: Uint8Array, type: string) {
  if (!bytes.length || bytes.length > MAX_AVATAR_BYTES || !AVATAR_TYPES.has(type)) return false;
  if (type === 'image/png') return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return bytes.length >= 12
    && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
    && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
}

export function decodeAvatarDataUrl(value: string) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  const bytes = Uint8Array.from(Buffer.from(match[2], 'base64'));
  return isValidAvatar(bytes, match[1]) ? { contentType: match[1], bytes } : null;
}

export function safeDownloadName(name: string) {
  const cleaned = name.replace(/[\r\n\\/\0]/g, '_').trim();
  return cleaned.slice(0, 180) || 'challenge-file';
}

export function downloadContentDisposition(filename: string) {
  const name = Buffer.from(safeDownloadName(filename), 'utf8').toString('utf8');
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (char) =>
    '%' + char.charCodeAt(0).toString(16).toUpperCase());
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export function challengeImageMimeType(bytes: Uint8Array): string | undefined {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  if (bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(String.fromCharCode(...bytes.slice(0, 6)))) return 'image/gif';
  return undefined;
}

export function isZipArchive(bytes: Uint8Array, name: string) {
  const signature = bytes.length >= 4
    && bytes[0] === 0x50
    && bytes[1] === 0x4b
    && [0x03, 0x05, 0x07].includes(bytes[2])
    && [0x04, 0x06, 0x08].includes(bytes[3]);
  return signature && name.toLowerCase().endsWith('.zip');
}

export async function readBoundedFormData(
  request: Request,
  maxFileBytes: number,
): Promise<{ status: 'ok'; formData: FormData } | { status: 'too_large' } | { status: 'invalid' }> {
  const maxTotalBytes = maxFileBytes + 128 * 1024;
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > maxTotalBytes) {
    return { status: 'too_large' };
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    return { status: 'invalid' };
  }

  if (!request.body) {
    return { status: 'invalid' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxTotalBytes) {
          await reader.cancel().catch(() => undefined);
          return { status: 'too_large' };
        }
        chunks.push(value);
      }
    }
  } catch {
    return { status: 'invalid' };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const syntheticRequest = new Request('http://localhost/upload', {
      method: 'POST',
      headers: { 'content-type': contentType },
      body: combined,
    });
    const formData = await syntheticRequest.formData();
    return { status: 'ok', formData };
  } catch {
    return { status: 'invalid' };
  }
}
