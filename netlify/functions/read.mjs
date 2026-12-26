// Dibaca semua pengunjung: data folder/video dan gambar
import { getStore } from "@netlify/blobs";

export default async (req) => {
  const store = getStore({ name: "ji-explorer", consistency: "strong" });
  const url = new URL(req.url);

  if (url.pathname === "/api/data") {
    const data = await store.get("data", { type: "json" });
    return Response.json({ data }, { headers: { "cache-control": "no-store" } });
  }

  const id = url.searchParams.get("id") || "";
  if (!/^[a-f0-9-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  if (url.pathname === "/api/video") return video(req, store, id);
  const img = await store.getWithMetadata("img/" + id, { type: "arrayBuffer" });
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(img.data, {
    headers: {
      "content-type": img.metadata.type,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
};

// Kirim video sesuai bagian (Range) yang diminta pemutar
const PART = 3 * 1024 * 1024;
async function video(req, store, id) {
  const meta = await store.get(`vid/${id}/meta`, { type: "json" });
  if (!meta) return new Response("Not found", { status: 404 });
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  let start = 0, end = meta.size - 1;
  if (range && (range[1] || range[2])) {
    if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(Number(range[2]), end); }
    else start = Math.max(meta.size - Number(range[2]), 0);
  }
  if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${meta.size}` } });
  let n = Math.floor(start / PART);
  const body = new ReadableStream({
    async pull(out) {
      if (n * PART > end) return out.close();
      const part = await store.get(`vid/${id}/${n}`, { type: "arrayBuffer" });
      if (!part) return out.error(new Error("Potongan video hilang"));
      out.enqueue(new Uint8Array(part).subarray(Math.max(start - n * PART, 0), end - n * PART + 1));
      n++;
    },
  });
  const headers = { "content-type": meta.type, "accept-ranges": "bytes", "content-length": String(end - start + 1), "x-content-type-options": "nosniff" };
  if (range) headers["content-range"] = `bytes ${start}-${end}/${meta.size}`;
  return new Response(body, { status: range ? 206 : 200, headers });
}

export const config = { path: ["/api/data", "/api/image", "/api/video"] };
