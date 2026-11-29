let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) msg = errBody.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function uploadFile(file: File): Promise<{ file_path: string; file_name: string; size: number }> {
  const form = new FormData();
  form.append('file', file);
  return apiFetch('/api/upload', {
    method: 'POST',
    body: form,
  });
}

export async function downloadProtectedFile(pathOrFilename: string, displayName?: string): Promise<void> {
  const url = pathOrFilename.startsWith('/')
    ? pathOrFilename
    : `/api/files/${encodeURIComponent(pathOrFilename)}`;
  const headers = new Headers();
  if (authToken && url.startsWith('/api/')) headers.set('Authorization', `Bearer ${authToken}`);
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error('Unable to download file.');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = displayName || pathOrFilename.split('/').pop() || 'download';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function fetchProtectedBlobUrl(
  pathOrFilename: string
): Promise<{ url: string; contentType: string }> {
  const isApi = pathOrFilename.startsWith('/api/') || !pathOrFilename.startsWith('/');
  const base = pathOrFilename.startsWith('/')
    ? pathOrFilename
    : `/api/files/${encodeURIComponent(pathOrFilename)}`;
  const url = isApi ? `${base}${base.includes('?') ? '&' : '?'}inline=1` : base;
  const headers = new Headers();
  if (authToken && isApi) headers.set('Authorization', `Bearer ${authToken}`);
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error('Unable to load TDS file.');
  }
  const contentType = res.headers.get('Content-Type') || 'application/octet-stream';
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  return { url: objectUrl, contentType };
}

const protectedDataUrlCache = new Map<string, string>();

export async function fetchProtectedDataUrl(pathOrFilename?: string | null): Promise<string | null> {
  const raw = String(pathOrFilename || '').trim();
  if (!raw) return null;
  if (raw.startsWith('data:')) return raw;
  if (protectedDataUrlCache.has(raw)) {
    return protectedDataUrlCache.get(raw) || null;
  }
  const isApi = raw.startsWith('/api/') || !raw.startsWith('/');
  const base = raw.startsWith('/')
    ? raw
    : `/api/files/${encodeURIComponent(raw.split('/').pop() || raw)}`;
  const url = isApi ? `${base}${base.includes('?') ? '&' : '?'}inline=1` : base;
  const headers = new Headers();
  if (authToken && isApi) headers.set('Authorization', `Bearer ${authToken}`);
  try {
    const res = await fetch(url, { headers });
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (dataUrl) protectedDataUrlCache.set(raw, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

