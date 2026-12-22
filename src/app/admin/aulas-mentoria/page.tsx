import { requireAdmin } from "@/lib/auth/session";
import { arvoreAulas, trava, type Aula, type Modulo } from "@/lib/mentorias/conteudo";
import { ActionButton, ActionForm } from "@/components/admin/action-form";
import { Badge, Button, Card, Input, PageHeader, Textarea } from "@/components/ui/primitives";
import { apagarAula, apagarMaterial, apagarModulo, mover, novoMaterial, salvarAula, salvarModulo, travarAulas } from "@/app/admin/paridade-actions";

export const metadata = { title: "Aulas da mentoria" };

function ModuleForm({ m }: { m?: Modulo }) {
  return (
    <ActionForm action={salvarModulo} reset={!m} className="grid gap-2 sm:grid-cols-2">
      {m && <input type="hidden" name="id" value={m.id} />}
      <Input name="title" defaultValue={m?.title} placeholder="Nome do módulo" required />
      <Input name="cover" defaultValue={m?.cover_image_url ?? ""} placeholder="Link da imagem de capa (opcional)" />
      <Textarea name="description" defaultValue={m?.description ?? ""} placeholder="Descrição (opcional)" rows={2} className="min-h-0 sm:col-span-2" />
      <Input name="days" type="number" min={0} defaultValue={m?.unlock_after_days ?? ""} placeholder="Liberar após X dias (opcional)" />
      <Button type="submit">{m ? "Salvar módulo" : "Criar módulo"}</Button>
    </ActionForm>
  );
}
function LessonForm({ module, a }: { module: string; a?: Aula }) {
  return (
    <ActionForm action={salvarAula} reset={!a} className="grid gap-2 sm:grid-cols-[1fr_1fr_110px_150px_auto]">
      <input type="hidden" name="module" value={module} />{a && <input type="hidden" name="id" value={a.id} />}
      <Input name="title" defaultValue={a?.title} placeholder="Nome da aula" required />
      <Input name="video" defaultValue={a?.video_url ?? ""} placeholder="Link ou embed do vídeo" />
      <Input name="duration" defaultValue={a?.duration_label ?? ""} placeholder="18:24" />
      <Input name="days" type="number" min={0} defaultValue={a?.unlock_after_days ?? ""} placeholder="Liberar após dias" />
      <Button type="submit">{a ? "Salvar" : "Criar aula"}</Button>
    </ActionForm>
  );
}
const Order = ({ tipo, id }: { tipo: string; id: string }) => (
  <>
    <ActionButton action={mover} fields={{ tipo, id, dir: "-1" }} variant="ghost" label="Subir" />
    <ActionButton action={mover} fields={{ tipo, id, dir: "1" }} variant="ghost" label="Descer" />
  </>
);

export default async function CourseAdminPage() {
  await requireAdmin();
  const [modules, locked] = await Promise.all([arvoreAulas(), trava()]);
  return (
    <>
      <PageHeader title="Aulas da mentoria" description="Módulos e aulas que os mentorados veem em Aulas da mentoria. Para conferir como aluno, use Ver como em Aprovações ou Membros."
        actions={<><Badge tone={locked ? "gold" : "ok"}>{locked ? "Travadas" : "Liberadas"}</Badge><ActionButton action={travarAulas} fields={{ on: locked ? "0" : "1" }} label={locked ? "Liberar aulas" : "Travar aulas"} /></>} />
      <div className="space-y-4">
        {modules.map((m) => (
          <Card key={m.id} className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 text-[15px] font-semibold">{m.title}{m.unlock_after_days ? <span className="text-[12px] text-fg-3"> · libera após {m.unlock_after_days} dia(s)</span> : null}</div>
              <Order tipo="modulo" id={m.id} />
              <ActionButton action={apagarModulo} fields={{ id: m.id }} variant="ghost" label="Remover" confirm={`Remover o módulo "${m.title}" e todas as aulas dele?`} />
            </div>
            <details><summary className="cursor-pointer text-[12.5px] text-fg-3">Editar módulo</summary><div className="mt-2"><ModuleForm m={m} /></div></details>
            {m.lessons.map((a) => (
              <details key={a.id} className="border-t border-line-soft pt-3">
                <summary className="cursor-pointer text-[13.5px]">{a.title} <span className="text-fg-3">{a.duration_label}{a.materials.length ? ` · ${a.materials.length} material(is)` : ""}</span></summary>
                <div className="mt-3 space-y-3">
                  <LessonForm module={m.id} a={a} />
                  <div className="flex gap-2"><Order tipo="aula" id={a.id} /><ActionButton action={apagarAula} fields={{ id: a.id }} variant="ghost" label="Remover aula" confirm={`Remover a aula "${a.title}"?`} /></div>
                  {a.materials.map((x) => (
                    <div key={x.id} className="flex items-center gap-2 text-[13px]"><a href={x.file_url} target="_blank" rel="noreferrer" className="flex-1 text-gold-light">{x.title}</a><ActionButton action={apagarMaterial} fields={{ id: x.id }} variant="ghost" label="Remover" confirm={`Remover "${x.title}"?`} /></div>
                  ))}
                  <ActionForm action={novoMaterial} reset className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="lesson" value={a.id} />
                    <Input name="title" placeholder="Nome do material" required className="w-56" />
                    <input name="file" type="file" aria-label="Arquivo" className="text-[12px]" />
                    <Input name="url" type="url" placeholder="ou link" className="w-56" />
                    <Button type="submit" size="sm">Adicionar material</Button>
                  </ActionForm>
                </div>
              </details>
            ))}
            <div className="border-t border-line-soft pt-3"><LessonForm module={m.id} /></div>
          </Card>
        ))}
        <Card className="p-5"><div className="mb-3 text-[14px] font-semibold">Novo módulo</div><ModuleForm /></Card>
      </div>
    </>
  );
}
