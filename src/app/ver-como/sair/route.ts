import { NextResponse, type NextRequest } from "next/server";

// GET de propósito: com o "Ver como" ligado, server actions são recusadas.
export function GET(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/admin/aprovacoes", request.url));
  res.cookies.delete("ap_view_as");
  return res;
}
