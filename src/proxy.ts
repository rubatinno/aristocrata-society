import { NextResponse, type NextRequest } from "next/server";

// Verificação otimista: sem cookie de sessão, nem tenta renderizar áreas privadas.
// A autorização de verdade acontece no servidor (requireUser) e no banco (RLS).
const PRIVATE = ["/app", "/admin", "/onboarding"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PRIVATE.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !request.cookies.get("ap_session")) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  // "Ver como" é só leitura: recusa server actions enquanto o cookie existir (a sessão também recusa).
  if (request.method !== "GET" && request.method !== "HEAD" && request.cookies.has("ap_view_as") && PRIVATE.some((p) => pathname.startsWith(p))) {
    return new NextResponse("Modo visualização: nada pode ser alterado.", { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*", "/admin/:path*", "/onboarding/:path*", "/aguardando/:path*"] };
