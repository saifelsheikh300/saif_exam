import { CORS_HEADERS } from './cors.ts';

export function okResponse<T>(data: T, requestId = crypto.randomUUID(), status = 200): Response {
  return new Response(
    JSON.stringify({ success: true, data, error: null, request_id: requestId }),
    { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
  );
}

export function errorResponse(
  code: string,
  message: string,
  status = 400,
  requestId = crypto.randomUUID(),
  details: unknown = undefined,
): Response {
  return new Response(
    JSON.stringify({
      success: false,
      data: null,
      error: { code, message, ...(details !== undefined ? { details } : {}) },
      request_id: requestId,
    }),
    { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
  );
}
