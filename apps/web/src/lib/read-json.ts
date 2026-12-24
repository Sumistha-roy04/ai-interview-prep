/** The JSON body of a request, or null when it isn't JSON or is longer than `maxBytes`. Reading stops at the limit. */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.body || Number(request.headers.get("content-length")) > maxBytes) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(all));
  } catch {
    return null;
  }
}

/** Room for an interview's turns with their code and drawings; hosts such as Vercel stop at about the same size. */
export const MAX_TURNS_BYTES = 4 * 1024 * 1024;

/** Room for anything else people send as JSON; the longest is a pasted job description. */
export const MAX_FORM_BYTES = 256 * 1024;
