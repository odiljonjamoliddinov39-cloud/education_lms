// Same-origin forwarder to the backend, used by the Mini App only when a
// student's network can load this site but cannot reach the backend's address
// directly (see src/api.js). Set BACKEND_URL in this Vercel project's
// environment variables to the backend origin (no trailing slash), the same
// value as VITE_API_URL. Edge runtime so request bodies stream through
// untouched (JSON and multipart alike).
export const config = { runtime: 'edge' };

const STRIP = ['host', 'connection', 'content-length', 'transfer-encoding', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-for', 'x-real-ip', 'forwarded', 'via'];

export default async function handler(request) {
  const backend = (process.env.BACKEND_URL || '').replace(/\/+$/, '');
  if (!backend) {
    return Response.json({ error: 'BACKEND_URL is not configured on the Mini App project' }, { status: 502 });
  }

  const url = new URL(request.url);
  const target = `${backend}${url.pathname}${url.search}`;

  const headers = new Headers(request.headers);
  for (const h of STRIP) headers.delete(h);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      duplex: hasBody ? 'half' : undefined,
      redirect: 'manual',
    });
    const out = new Headers(upstream.headers);
    out.delete('content-encoding');
    out.delete('content-length');
    return new Response(upstream.body, { status: upstream.status, headers: out });
  } catch {
    return Response.json({ error: 'Backend unreachable' }, { status: 502 });
  }
}
