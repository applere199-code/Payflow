export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

export async function api<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = path.startsWith('/api') ? path : `/api${path}`;
  const res = await fetch(url, {
    method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: options.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text.slice(0, 300) };
  }

  if (!res.ok) {
    const raw = data?.error;
    const code = typeof raw === 'string' ? raw : (raw?.code ?? 'request_failed');
    const message =
      (typeof raw === 'object' && raw?.message) ||
      data?.message ||
      'Une erreur est survenue. Veuillez réessayer.';
    throw new ApiError(res.status, code, message, data?.details);
  }
  return data as T;
}

export async function apiBlob(path: string): Promise<Blob> {
  const res = await fetch(path.startsWith('/api') ? path : `/api${path}`, { credentials: 'same-origin' });
  if (!res.ok) {
    let message = 'Téléchargement impossible.';
    try {
      const data = await res.json();
      message = data?.message ?? data?.error?.message ?? message;
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, 'download_failed', message);
  }
  return res.blob();
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Une erreur inattendue est survenue.';
}
