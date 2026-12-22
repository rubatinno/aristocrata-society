import "server-only";
import fs from "node:fs";
import path from "node:path";
import { UNIVERSITY_BASE, type CampusPayload } from "./aristocrata-catalog";

export * from "./aristocrata-catalog";

/** Grade salva em data/ (leitura de 29/11/2026), usada quando não há credencial da University. */
export function snapshotPayload(): CampusPayload {
  const file = path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "university-campus-snapshot.json");
  return JSON.parse(fs.readFileSync(file, "utf8")) as CampusPayload;
}

export const liveConfigured = () => Boolean(process.env.UNIVERSITY_EMAIL && process.env.UNIVERSITY_PASSWORD);

/** Lê a grade ao vivo entrando com a conta de serviço (UNIVERSITY_EMAIL / UNIVERSITY_PASSWORD). */
export async function fetchCampusLive(): Promise<CampusPayload> {
  const base = (process.env.UNIVERSITY_API_BASE_URL || UNIVERSITY_BASE).replace(/\/$/, "");
  const login = await fetch(`${base}/api/auth/entrar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: process.env.UNIVERSITY_EMAIL, senha: process.env.UNIVERSITY_PASSWORD }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const lj = await login.json().catch(() => ({}));
  if (!login.ok || lj?.ok === false) throw new Error(typeof lj?.msg === "string" ? `University: ${lj.msg}` : `University recusou o login (${login.status}).`);
  const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  if (!cookie) throw new Error("A University não devolveu sessão no login.");
  const res = await fetch(`${base}/api/area/campus`, { headers: { cookie }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j?.ok || !Array.isArray(j.cursos)) throw new Error(typeof j?.msg === "string" ? `University: ${j.msg}` : `Grade indisponível (${res.status}).`);
  return j as CampusPayload;
}
