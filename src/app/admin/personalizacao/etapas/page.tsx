import { requireAdmin } from "@/lib/auth/session";
import { sys } from "@/lib/db/client";
import { PageHeader } from "@/components/ui/primitives";
import { EtapasEditor, type CatalogOption } from "@/components/admin/personalizacao-ui";
import { getSetting } from "@/lib/settings";
import { SELF_SKILLS } from "@/lib/diagnosis/schema";
import { metaLine } from "../meta";

export const metadata = { title: "Etapas da rotina" };

export default async function EtapasPage() {
  await requireAdmin();
  const [etapas, diag, m] = await Promise.all([getSetting("etapas"), getSetting("diagnostico"), metaLine("etapas")]);
  const catalog = await sys((tx) => tx.q<CatalogOption>(
    `select l.external_id as ext, l.title, concat_ws(' › ', c.name, s.name) as "where", l.duration_minutes as minutes, (l.status = 'published') as published
       from university_lessons l
       left join university_modules md on md.id = l.module_id
       left join university_subjects s on s.id = md.subject_id
       left join university_campuses c on c.id = s.campus_id
      where l.status <> 'archived' and l.external_id is not null
      order by coalesce(c.sort, 0), coalesce(s.sort, 0), coalesce(md.sort, 0), l.sort, l.title`));
  return (
    <>
      <PageHeader eyebrow="Personalização" title="Etapas da rotina"
        description="A sequência da mentoria: quais etapas existem, em que ordem, quais aulas entram em cada uma e como a defasagem de cada mentorado é lida. Cada pessoa recebe a ordem conforme as próprias defasagens." />
      <EtapasEditor key={m.stamp} initial={etapas} customized={m.customized} meta={m.meta} catalog={catalog} estrutura={diag.estrutura}
        skills={SELF_SKILLS.map(([k, l]) => [k, l])} dificuldades={diag.dificuldades.map(({ value, label }) => ({ value, label }))} />
    </>
  );
}
