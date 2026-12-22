"use server";

import { z } from "zod";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireMentor, requireStaff, type CurrentUser } from "@/lib/auth/session";
import { issueToken, tokenLink } from "@/lib/auth/tokens";
import { layoutEmail, sendEmail } from "@/lib/email";
import { asUser, sys } from "@/lib/db/client";
import { audit } from "@/lib/audit";
import * as pes from "@/lib/mentorias/pessoas";
import * as ct from "@/lib/mentorias/conteudo";
import * as ge from "@/lib/mentorias/gestao";
import * as area from "@/lib/mentee-area/service";
import { uploadNoteImage } from "@/lib/mentee-area/storage";
import { decideApproval } from "./actions";

export type R = { ok: true; message?: string } | { ok: false; error: string };

/** Confere o papel, roda, registra e devolve a mensagem de regra para a tela. */
async function run(nivel: "staff" | "admin", acao: string, fn: (u: CurrentUser) => Promise<unknown>): Promise<R> {
  const u = nivel === "admin" ? await requireAdmin() : await requireMentor();
  try {
    const out = await fn(u);
    await asUser(u.id, (tx) => audit(tx, u.id, acao, "agendamento", null, {})).catch(() => undefined);
    revalidatePath("/admin", "layout");
    return { ok: true, message: typeof out === "string" ? out : undefined };
  } catch (e) {
    if (e instanceof pes.Regra) return { ok: false, error: e.message };
    if (e instanceof z.ZodError) return { ok: false, error: "Dados inválidos." };
    console.error(`[${acao}]`, e);
    return { ok: false, error: "Não foi possível salvar." };
  }
}
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const id = (f: FormData, k = "id") => z.string().uuid().parse(s(f, k));
const email = (f: FormData) => z.string().email("E-mail inválido.").parse(s(f, "email").toLowerCase());
const cargo = (f: FormData) => z.enum(["mentee", "mentor", "admin"]).parse(s(f, "cargo"));
const num = (f: FormData, k: string) => (s(f, k) === "" ? null : Number(s(f, k).replace(",", ".")));
const inteiro = (f: FormData, k: string) => { const n = num(f, k); return n != null && n > 0 ? Math.round(n) : null; };

/* ------------------------------------------------------------ aprovações e membros */
export const aprovar = async (f: FormData) => run("staff", "membro.aprovado", async (u) => {
  const e = email(f), c = cargo(f);
  if (!u.isAdmin && c === "admin") throw new pes.Regra("Só admin aprova alguém como admin.");
  // Cadastro feito no Society: passa também pela aprovação dele (mentor principal, rotina, aviso).
  const [p] = await sys((tx) => tx.q<{ id: string }>(`select id from profiles where email = $1 and approval = 'pending' and deleted_at is null`, [e]));
  if (p && c === "mentee") {
    await pes.conferirMentor(u, e);
    const r = await decideApproval(p.id, true);
    if (!r.ok) throw new pes.Regra(r.error);
    return;
  }
  await pes.aprovarComo(u, e, c);
});
export const reprovar = async (f: FormData) => run("staff", "membro.reprovado", (u) => pes.reprovar(u, email(f)));
export const trocarCargo = async (f: FormData) => run("admin", "membro.cargo", () => pes.trocarCargo(email(f), cargo(f)));
export const remover = async (f: FormData) => run("admin", "membro.removido", (u) => pes.removerPessoa(u, email(f)));
export const definirSenha = async (f: FormData) => run("admin", "membro.senha", (u) => pes.definirSenha(u, email(f), String(f.get("senha") ?? "")));
export const definirPlano = async (f: FormData) => run("admin", "membro.plano", () =>
  sys((tx) => tx.q(`update public.approved_mentees set plan_id = $2 where id = $1`, [id(f), s(f, "plano") ? id(f, "plano") : null])));
export const definirTermos = async (f: FormData) => run("admin", "membro.termos", async () => {
  const inicio = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(s(f, "inicio")), fim = s(f, "fim");
  const dias = fim ? Math.round((Date.parse(fim) - Date.parse(inicio)) / 86_400_000) : null;
  if (dias != null && !(dias > 0)) throw new pes.Regra("A data final precisa ser depois do início.");
  await sys((tx) => tx.q(`update public.approved_mentees set starts_at = $2, duration_days_override = $3, total_calls_override = $4 where id = $1`, [id(f), inicio, dias, inteiro(f, "total")]));
});
export const convidar = async (f: FormData) => run("admin", "membro.convidado", async (u) => {
  const e = email(f), r = await pes.convidar(u, e, s(f, "nome"), cargo(f));
  if (!r.nova) return "Acesso liberado para a conta que já existia.";
  const link = tokenLink("invite", await issueToken(r.societyId, "invite", u.id));
  const sent = await sendEmail(e, "Seu acesso à Aristocrata Society", layoutEmail("Bem-vindo.", "Defina sua senha para ativar o acesso — o link vale por 7 dias.", { label: "Ativar meu acesso", href: link }));
  return sent.sent ? "Convite enviado por e-mail." : `Envie este link para a pessoa: ${link}`;
});
export const definirAdmin = async (f: FormData) => run("admin", "equipe.admin", () => pes.definirAdmin(id(f), s(f, "on") === "1"));
export const removerDaEquipe = async (f: FormData) => run("admin", "equipe.removido", (u) => pes.removerDaEquipe(u, id(f)));

/* ------------------------------------------------------------ ver como e modo mentor */
const COOKIE = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 2 };
export async function verComo(f: FormData) {
  const u = await requireAdmin();
  let alvo: Awaited<ReturnType<typeof pes.alvoVerComo>>;
  try {
    alvo = await pes.alvoVerComo(email(f));
  } catch (e) {
    if (e instanceof pes.Regra) redirect(`/admin/aprovacoes?status=approved&erro=${encodeURIComponent(e.message)}`);
    throw e;
  }
  if (alvo.id === u.id) redirect("/admin");
  (await cookies()).set("ap_view_as", alvo.id, COOKIE);
  redirect(alvo.student ? "/app" : "/admin");
}
export async function modoMentor() {
  const u = await requireAdmin();
  if (!u.roles.includes("mentor")) redirect("/admin");
  (await cookies()).set("ap_mentor_mode", "1", { ...COOKIE, maxAge: 60 * 60 * 24 * 30 });
  redirect("/admin");
}
export async function sairModoMentor() {
  await requireStaff();
  (await cookies()).delete("ap_mentor_mode");
  redirect("/admin");
}

/* ------------------------------------------------------------ ficha do mentorado (mentor e admin) */
export const novoLink = async (f: FormData) => run("staff", "mentorado.link", (u) => ct.novoLink(id(f), s(f, "title"), s(f, "url"), u.id));
export const apagarLink = async (f: FormData) => run("staff", "mentorado.link.apagado", () => ct.apagarLink(id(f)));
export const salvarGrupo = async (f: FormData) => run("staff", "mentorado.grupo", () => ct.salvarGrupo(id(f), s(f, "url")));
export const salvarResumo = async (menteeId: string, html: string) => run("staff", "mentorado.resumo", () => ct.salvarResumo(z.string().uuid().parse(menteeId), z.string().max(2_000_000).parse(html)));
export async function enviarImagemNota(menteeId: string, form: FormData) {
  await requireMentor();
  try {
    return { ok: true as const, data: await uploadNoteImage(z.string().uuid().parse(menteeId), z.instanceof(File).parse(form.get("file"))) };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Não foi possível enviar a imagem." };
  }
}
export const novaNota = async (f: FormData) => run("staff", "mentorado.nota", () => area.createNote(id(f, "mentee")));
export const salvarNota = async (menteeId: string, noteId: string, title: string, html: string) =>
  run("staff", "mentorado.nota", () => area.updateNote(z.string().uuid().parse(menteeId), z.string().uuid().parse(noteId), title.slice(0, 500), z.string().max(2_000_000).parse(html)));
export const apagarNota = async (f: FormData) => run("staff", "mentorado.nota.apagada", () => area.deleteNote(id(f, "mentee"), id(f)));
export const novaMeta = async (f: FormData) => run("staff", "mentorado.meta", (u) => ct.novaMeta(id(f, "mentee"), s(f, "title"), s(f, "kind") === "meta" ? "meta" : "tarefa", u.id));
export const marcarMeta = async (f: FormData) => run("staff", "mentorado.meta", () => area.toggleGoal(id(f, "mentee"), id(f), s(f, "on") === "1"));
export const apagarMeta = async (f: FormData) => run("staff", "mentorado.meta.apagada", () => ct.apagarMeta(id(f, "mentee"), id(f)));

/* ------------------------------------------------------------ ofertas e criativos (mentor e admin) */
export const salvarProduto = async (f: FormData) => run("staff", "produto.salvo", async () => {
  const mentee = id(f, "mentee"), pagina = s(f, "pagina"), drive = s(f, "drive");
  if (s(f, "id")) { await area.renameProduct(mentee, id(f), s(f, "name")); await area.updateProductLinks(mentee, id(f), pagina || null, drive || null); return; }
  if (!pagina || !drive) throw new pes.Regra("Página de vendas e Drive de criativos são obrigatórios.");
  await area.createProduct(mentee, s(f, "name"), pagina, drive);
});
export const apagarProduto = async (f: FormData) => run("staff", "produto.apagado", () => area.deleteProduct(id(f, "mentee"), id(f)));
export const salvarCriativo = async (f: FormData) => run("staff", "criativo.salvo", async () => {
  const c = { title: s(f, "title"), link: s(f, "link"), validated: f.get("validated") === "on", sales: Math.max(0, Math.round(num(f, "sales") ?? 0)), test_date: s(f, "test_date") || null };
  if (s(f, "id")) await area.updateCreative(id(f, "mentee"), id(f), c);
  else await area.createCreative(id(f, "mentee"), id(f, "product"), c);
});
export const apagarCriativo = async (f: FormData) => run("staff", "criativo.apagado", () => area.deleteCreative(id(f, "mentee"), id(f)));

/* ------------------------------------------------------------ Discord (próprias) e configurações */
export const novaDiscord = async (f: FormData) => run("staff", "discord.nova", (u) => ge.novaDiscord(u.id, s(f, "date"), inteiro(f, "quantity") ?? 1, f.get("completed") === "on", s(f, "notes"), u.id));
export const marcarDiscord = async (f: FormData) => run("staff", "discord.status", (u) => ge.atualizarDiscord(id(f), s(f, "on") === "1", u.isAdmin ? null : u.id));
export const apagarDiscord = async (f: FormData) => run("staff", "discord.apagada", (u) => ge.apagarDiscord(id(f), u.isAdmin ? null : u.id));
export const salvarPerfil = async (f: FormData) => run("staff", "mentor.perfil", (u) => ge.salvarPerfilMentor(u.id, {
  full_name: s(f, "full_name"), headline: s(f, "headline") || null,
  slug: s(f, "slug").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
  timezone: z.string().max(60).parse(s(f, "timezone")), meeting_location: s(f, "meeting_location") || null,
  booking_instructions: s(f, "booking_instructions") || null, avatar_url: s(f, "avatar_url") || null,
  session_duration_minutes: num(f, "session_duration_minutes") ?? 30, buffer_minutes: num(f, "buffer_minutes") ?? 10,
  booking_window_days: num(f, "booking_window_days") ?? 45, min_notice_hours: num(f, "min_notice_hours") ?? 1,
}));

/* ------------------------------------------------------------ controle de pagamentos (só admin) */
export const definirValor = async (f: FormData) => run("admin", "controle.valor", () => ge.definirValor(id(f), num(f, "rate")));
export const novoPagamento = async (f: FormData) => run("admin", "controle.pagamento", (u) => ge.novoPagamento(id(f), num(f, "amount") ?? 0, s(f, "paid_through"), s(f, "notes"), u.id));
export const apagarPagamento = async (f: FormData) => run("admin", "controle.pagamento.apagado", () => ge.apagarPagamento(id(f)));
export const novaDiscordDe = async (f: FormData) => run("admin", "controle.discord", (u) => ge.novaDiscord(id(f), s(f, "date"), inteiro(f, "quantity") ?? 1, true, s(f, "notes"), u.id));

/* ------------------------------------------------------------ aulas da mentoria (só admin) */
export const travarAulas = async (f: FormData) => run("admin", "aulas.trava", () => ct.travar(s(f, "on") === "1"));
export const salvarModulo = async (f: FormData) => run("admin", "aulas.modulo", () => ct.salvarModulo(s(f, "id") ? id(f) : null, { title: s(f, "title"), description: s(f, "description"), cover: s(f, "cover"), days: inteiro(f, "days") }));
export const salvarAula = async (f: FormData) => run("admin", "aulas.aula", () => ct.salvarAula(s(f, "id") ? id(f) : null, id(f, "module"), { title: s(f, "title"), video: s(f, "video"), duration: s(f, "duration"), days: inteiro(f, "days") }));
export const mover = async (f: FormData) => run("admin", "aulas.ordem", () => ct.mover(s(f, "tipo") === "modulo" ? "modulo" : "aula", id(f), s(f, "dir") === "-1" ? -1 : 1));
export const apagarModulo = async (f: FormData) => run("admin", "aulas.modulo.apagado", () => ct.apagarModulo(id(f)));
export const apagarAula = async (f: FormData) => run("admin", "aulas.aula.apagada", () => ct.apagarAula(id(f)));
export const novoMaterial = async (f: FormData) => run("admin", "aulas.material", () => { const file = f.get("file"); return ct.novoMaterial(id(f, "lesson"), s(f, "title"), s(f, "url"), file instanceof File ? file : null); });
export const apagarMaterial = async (f: FormData) => run("admin", "aulas.material.apagado", () => ct.apagarMaterial(id(f)));
