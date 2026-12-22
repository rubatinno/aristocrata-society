import { requireAdmin } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { DiagnosticoEditor } from "@/components/admin/personalizacao-ui";
import { getSetting } from "@/lib/settings";
import { metaLine } from "../meta";

export const metadata = { title: "Diagnóstico" };

export default async function DiagnosticoPage() {
  await requireAdmin();
  const [v, m] = await Promise.all([getSetting("diagnostico"), metaLine("diagnostico")]);
  return (
    <>
      <PageHeader eyebrow="Personalização" title="Diagnóstico" description="As opções que o mentorado vê no questionário de entrada. Mudanças valem para quem responder a partir de agora." />
      <DiagnosticoEditor key={m.stamp} initial={v} customized={m.customized} meta={m.meta} />
    </>
  );
}
