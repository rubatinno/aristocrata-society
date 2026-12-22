import { redirect } from "next/navigation";

/** Créditos saiu do painel (30/11/2026): plano e validade ficam na página de cada mentorado, aba Mentorias. */
export default function CreditsPage() {
  redirect("/admin/mentorados");
}
