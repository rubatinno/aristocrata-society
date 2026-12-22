import { requireAdmin } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { RotinaEditor } from "@/components/admin/personalizacao-ui";
import { getSetting } from "@/lib/settings";
import { metaLine } from "../meta";

export const metadata = { title: "Rotina padrão" };

export default async function RotinaPage() {
  await requireAdmin();
  const [v, m] = await Promise.all([getSetting("rotina"), metaLine("rotina")]);
  return (
    <>
      <PageHeader eyebrow="Personalização" title="Rotina padrão" description="Quanto tempo e em que horários a rotina de um mentorado novo é montada." />
      <RotinaEditor key={m.stamp} initial={v} customized={m.customized} meta={m.meta} />
    </>
  );
}
