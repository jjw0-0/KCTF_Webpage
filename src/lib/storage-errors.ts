export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function fileErrorResponse(error: unknown): Response {
  if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
  console.error('File operation failed', error);
  return Response.json({ error: '파일을 처리하지 못했습니다. 다시 시도해 주세요.' }, { status: 500 });
}
