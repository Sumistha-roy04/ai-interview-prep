/**
 * Downloads a character with progress and retries, and hands back a blob URL.
 * A dropped connection part-way through a multi-megabyte file should not end the interview.
 */
export async function fetchAvatar(url: string, onProgress?: (pct: number) => void, attempts = 3): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`The interviewer file returned ${res.status}`);
      const total = Number(res.headers.get("content-length")) || 0;
      if (!res.body || !total) return URL.createObjectURL(await res.blob());
      const reader = res.body.getReader();
      const chunks: BlobPart[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        onProgress?.(Math.min(100, Math.round((loaded / total) * 100)));
      }
      return URL.createObjectURL(new Blob(chunks, { type: "model/gltf-binary" }));
    } catch (e) {
      if (attempt >= attempts) throw e;
      await new Promise((r) => setTimeout(r, 600 * 2 ** (attempt - 1)));
    }
  }
}
