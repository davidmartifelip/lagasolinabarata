/** fetch with a time limit. AbortSignal.any would do it, but it is missing before iOS 17.4. */
export async function fetchWithTimeout(url, signal, ms) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, ms);
  try {
    const res = await fetch(url, { signal: controller.signal });
    // Read the body here so that the limit covers it too
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
