import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";

/** Baixa o anexo de um documento. RLS garante: só o dono e a equipe atribuída leem. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autorizado", { status: 401 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return new Response("Não encontrado", { status: 404 });
  const [doc] = await asUser(user.id, (tx) => tx.q<{ file_name: string; file_type: string; file_data: Uint8Array }>(
    `select file_name, file_type, file_data from student_documents where id = $1 and file_data is not null`, [id]));
  if (!doc) return new Response("Não encontrado", { status: 404 });
  return new Response(Buffer.from(doc.file_data), {
    headers: {
      "Content-Type": doc.file_type || "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.file_name || "arquivo")}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
