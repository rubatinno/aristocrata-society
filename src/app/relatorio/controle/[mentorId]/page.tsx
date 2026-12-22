import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { entradas, mentorPorId } from "@/lib/mentorias/gestao";
import { PrintButton } from "@/components/admin/print-button";

export const metadata = { title: "Relatório de chamadas" };
const br = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const day = (v?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? v! : "");

/** Fora do /admin de propósito: folha limpa, em papel branco, para salvar em PDF. */
export default async function ControlReport({ params, searchParams }: { params: Promise<{ mentorId: string }>; searchParams: Promise<{ after?: string; before?: string }> }) {
  await requireAdmin();
  const { mentorId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(mentorId)) notFound();
  const sp = await searchParams;
  const after = day(sp.after), until = day(sp.before) || new Date().toISOString().slice(0, 10);
  const mentor = await mentorPorId(mentorId);
  if (!mentor) notFound();
  const rows = await entradas(mentorId, after, until);
  const total = rows.reduce((a, r) => a + r.quantity, 0), discord = rows.filter((r) => r.discord).reduce((a, r) => a + r.quantity, 0);
  return (
    <div className="mx-auto min-h-screen max-w-2xl bg-white px-8 py-10 text-neutral-900 print:min-h-0 print:py-0">
      <div className="flex justify-between print:hidden"><p className="text-sm text-neutral-500">Use o botão para salvar como PDF.</p><PrintButton /></div>
      <div className="mt-8 border-b border-neutral-200 pb-4 print:mt-0">
        <h1 className="text-xl font-semibold">Relatório de chamadas · {mentor.name}</h1>
        <p className="text-sm text-neutral-600">Período: {after ? `de ${br(after)} ` : ""}até {br(until)}</p>
      </div>
      <table className="mt-6 w-full border-collapse text-sm">
        <thead><tr className="border-b border-neutral-300 text-left text-xs uppercase text-neutral-500"><th className="py-2">Data</th><th>Mentorado</th><th>E-mail</th><th className="text-right">Qtd</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.id} className="border-b border-neutral-100"><td className="py-2 pr-2 whitespace-nowrap">{r.discord ? br(r.date) : new Date(r.date).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</td><td className="pr-2">{r.who}</td><td className="pr-2 text-neutral-600">{r.email || "—"}</td><td className="text-right">{r.quantity}</td></tr>)}
          {!rows.length && <tr><td colSpan={4} className="py-8 text-center text-neutral-400">Nenhuma chamada nesse período.</td></tr>}
        </tbody>
      </table>
      <div className="mt-6 flex justify-between border-t border-neutral-300 pt-4 text-sm font-medium">
        <span>{total} chamada(s) no total ({total - discord} individuais + {discord} Discord)</span>
        {mentor.rate != null && <span>{(total * mentor.rate).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>}
      </div>
    </div>
  );
}
