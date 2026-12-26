export const API_1 = 'http://api-1:3000';
export const API_2 = 'http://api-2:3000';
export const PROXY = 'http://proxy:8080';

export interface Reply {
  status: number;
  body: any;
  /** The body exactly as it was sent. */
  text: string;
  headers: Headers;
}

/** Sends one request. `user` is encoded the way the web page does it. */
export async function send(
  method: string,
  url: string,
  options: { user?: string; headers?: Record<string, string>; body?: unknown } = {},
): Promise<Reply> {
  const headers: Record<string, string> = { ...options.headers };
  if (options.user !== undefined) headers['X-User-Id'] = encodeURIComponent(options.user);
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : undefined, text, headers: response.headers };
}
