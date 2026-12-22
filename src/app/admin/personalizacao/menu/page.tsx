import { requireAdmin } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { MenuEditor } from "@/components/admin/personalizacao-ui";
import { getSetting, MENU_FIXOS } from "@/lib/settings";
import { STUDENT_NAV } from "@/lib/nav";
import { metaLine } from "../meta";

export const metadata = { title: "Menu do mentorado" };

export default async function MenuPage() {
  await requireAdmin();
  const [v, m] = await Promise.all([getSetting("menu"), metaLine("menu")]);
  const sections = STUDENT_NAV.map((s) => ({ title: s.title, items: s.items.map(({ label, href }) => ({ label, href })) }));
  return (
    <>
      <PageHeader eyebrow="Personalização" title="Menu do mentorado" description="Quais abas aparecem para os mentorados. Aba desligada some do menu e da busca." />
      <MenuEditor key={m.stamp} initial={v} customized={m.customized} meta={m.meta} sections={sections} fixos={MENU_FIXOS} />
    </>
  );
}
