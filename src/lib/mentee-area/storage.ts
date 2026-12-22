import "server-only";

/**
 * Imagens das anotações: mesmo bucket público do agendamento (note-images/<mentorado>/<uuid>.<ext>).
 * O Society ainda não usa o Supabase Auth, então o envio vai com a service role, só no servidor.
 */
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };
const MAX = 4 * 1024 * 1024; // abaixo do limite de corpo das funções da Vercel

export async function uploadNoteImage(me: string, file: File) {
  const base = process.env.SUPABASE_AUTH_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("O envio de imagens ainda não foi configurado.");
  const ext = TYPES[file.type];
  if (!ext) throw new Error("Use uma imagem PNG, JPG, GIF ou WebP.");
  if (file.size > MAX) throw new Error("A imagem passa de 4 MB.");
  const path = `${me}/${crypto.randomUUID()}.${ext}`;
  const res = await fetch(`${base}/storage/v1/object/note-images/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": file.type, "cache-control": "max-age=3600" },
    body: await file.arrayBuffer(),
  });
  if (!res.ok) throw new Error("Não foi possível enviar a imagem.");
  return `${base}/storage/v1/object/public/note-images/${path}`;
}
