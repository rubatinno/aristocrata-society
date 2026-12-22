"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileUp, Loader2, Pencil, Plus, RefreshCw } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { importLessons, saveLesson, syncUniversity } from "@/app/admin/actions";
import { cn } from "@/lib/utils";

export interface LessonForm {
  id?: string; title: string; description: string; externalId: string; url: string; durationMinutes: number;
  difficulty: "iniciante" | "intermediario" | "avancado"; tracks: ("direct" | "organic")[]; skills: string[]; priority: number;
  status: "draft" | "published" | "archived"; recommendable: boolean; moduleId: string; prerequisites: string[]; objectives: string[];
}

const EMPTY: LessonForm = { title: "", description: "", externalId: "", url: "", durationMinutes: 30, difficulty: "iniciante", tracks: ["direct"], skills: [], priority: 3, status: "published", recommendable: true, moduleId: "", prerequisites: [], objectives: [] };

export function LessonEditor({ initial, skills, modules, lessons, trigger }: {
  initial?: LessonForm; skills: { slug: string; name: string }[]; modules: { id: string; label: string }[]; lessons: { id: string; title: string }[]; trigger: "new" | "edit";
}) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<LessonForm>(initial ?? EMPTY);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof LessonForm>(k: K, v: LessonForm[K]) => setF((p) => ({ ...p, [k]: v }));
  const tog = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <>
      {trigger === "new" ? <Button variant="primary" onClick={() => { setF(EMPTY); setOpen(true); }}><Plus size={15} /> Nova aula</Button>
        : <button onClick={() => { setF(initial!); setOpen(true); }} className="rounded-lg p-1.5 text-fg-3 hover:bg-hover hover:text-fg" aria-label="Editar aula"><Pencil size={14} /></button>}
      <Dialog open={open} onClose={() => setOpen(false)} wide title={trigger === "new" ? "Nova aula" : "Editar aula"} description="Use o título, a duração e o link oficial exatamente como estão na Aristocrata University."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button variant="primary" disabled={pending} onClick={() => start(async () => {
            const r = await saveLesson({ ...f, objectives: f.objectives.filter(Boolean) });
            if (r.ok) { toast.success("Aula salva."); setOpen(false); router.refresh(); } else toast.error(r.error);
          })}>{pending && <Loader2 size={14} className="animate-spin" />} Salvar</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Título" htmlFor="l-t"><Input id="l-t" value={f.title} onChange={(e) => set("title", e.target.value)} /></Field></div>
          <Field label="ID externo (University)" htmlFor="l-e"><Input id="l-e" value={f.externalId} onChange={(e) => set("externalId", e.target.value)} /></Field>
          <Field label="Link oficial (https)" htmlFor="l-u"><Input id="l-u" value={f.url} onChange={(e) => set("url", e.target.value)} placeholder="https://" /></Field>
          <Field label="Duração (min)" htmlFor="l-d"><Input id="l-d" type="number" min={1} max={600} value={f.durationMinutes} onChange={(e) => set("durationMinutes", Number(e.target.value) || 1)} /></Field>
          <Field label="Módulo" htmlFor="l-m"><Select id="l-m" value={f.moduleId} onChange={(e) => set("moduleId", e.target.value)}><option value="">Sem módulo</option>{modules.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select></Field>
          <Field label="Dificuldade" htmlFor="l-df"><Select id="l-df" value={f.difficulty} onChange={(e) => set("difficulty", e.target.value as LessonForm["difficulty"])}><option value="iniciante">Iniciante</option><option value="intermediario">Intermediário</option><option value="avancado">Avançado</option></Select></Field>
          <Field label="Prioridade (1 = mais importante)" htmlFor="l-p"><Select id="l-p" value={f.priority} onChange={(e) => set("priority", Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</Select></Field>
          <Field label="Status" htmlFor="l-s"><Select id="l-s" value={f.status} onChange={(e) => set("status", e.target.value as LessonForm["status"])}><option value="published">Publicada</option><option value="draft">Rascunho</option><option value="archived">Arquivada</option></Select></Field>
          <label className="flex items-end gap-2.5 pb-2.5 text-[13px] text-fg-2"><input type="checkbox" className="accent-[#c8455c]" checked={f.recommendable} onChange={(e) => set("recommendable", e.target.checked)} /> Pode ser recomendada pelo motor</label>
          <div className="sm:col-span-2"><div className="mb-2 text-[12.5px] font-medium text-fg-2">Trajetórias</div>
            <div className="flex gap-2">{([["direct", "Tráfego Direto"], ["organic", "Tráfego Orgânico"]] as const).map(([v, l]) => <Chip key={v} on={f.tracks.includes(v)} onClick={() => set("tracks", tog(f.tracks, v))}>{l}</Chip>)}</div></div>
          <div className="sm:col-span-2"><div className="mb-2 text-[12.5px] font-medium text-fg-2">Competências desenvolvidas</div>
            <div className="flex flex-wrap gap-2">{skills.map((s) => <Chip key={s.slug} on={f.skills.includes(s.slug)} onClick={() => set("skills", tog(f.skills, s.slug))}>{s.name}</Chip>)}</div></div>
          <div className="sm:col-span-2"><div className="mb-2 text-[12.5px] font-medium text-fg-2">Pré-requisitos</div>
            <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">{lessons.filter((l) => l.id !== f.id).map((l) => <Chip key={l.id} on={f.prerequisites.includes(l.id)} onClick={() => set("prerequisites", tog(f.prerequisites, l.id))}>{l.title}</Chip>)}</div></div>
          <div className="sm:col-span-2"><Field label="Descrição" htmlFor="l-desc"><Textarea id="l-desc" rows={3} className="min-h-0" value={f.description} onChange={(e) => set("description", e.target.value)} /></Field></div>
          <div className="sm:col-span-2"><Field label="Objetivos de aprendizagem (um por linha)" htmlFor="l-o"><Textarea id="l-o" rows={3} className="min-h-0" value={f.objectives.join("\n")} onChange={(e) => set("objectives", e.target.value.split("\n"))} /></Field></div>
        </div>
      </Dialog>
    </>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("h-8 rounded-full border px-3 text-[12.5px] transition-colors", on ? "border-gold bg-gold-ghost text-gold-light" : "border-line text-fg-2 hover:text-fg")}>{children}</button>;
}

export function ImportButton({ defaultOpen }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const [format, setFormat] = useState<"json" | "csv">("json");
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ created: number; updated: number; errors: string[] } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <Button onClick={() => setOpen(true)}><FileUp size={15} /> Importar</Button>
      <Dialog open={open} onClose={() => { setOpen(false); setResult(null); router.replace("/admin/catalogo"); }} wide title="Importar aulas" description="Upsert por external_id: aulas existentes são atualizadas, novas são criadas. Formato completo em UNIVERSITY_INTEGRATION.md."
        footer={!result && <><Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button variant="primary" disabled={pending || !text.trim()} onClick={() => start(async () => {
            const r = await importLessons(format, text);
            if (r.ok) { setResult(r); router.refresh(); } else toast.error(r.error);
          })}>{pending && <Loader2 size={14} className="animate-spin" />} Importar</Button></>}>
        {result ? (
          <div className="space-y-3 text-[13.5px]">
            <p><span className="font-semibold text-gold-light">{result.created}</span> criada(s) · <span className="font-semibold">{result.updated}</span> atualizada(s)</p>
            {result.errors.length > 0 && <div className="max-h-60 overflow-y-auto rounded-xl border border-bad/30 bg-bad-ghost p-3 text-[12.5px] text-[#e8a0a0]">{result.errors.map((e) => <div key={e}>{e}</div>)}</div>}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex gap-2">{(["json", "csv"] as const).map((v) => <Chip key={v} on={format === v} onClick={() => setFormat(v)}>{v.toUpperCase()}</Chip>)}
              <label className="ml-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line px-3 text-[12.5px] text-fg-2 hover:text-fg">
                <FileUp size={13} /> Escolher arquivo
                <input type="file" accept=".json,.csv,text/csv,application/json" className="hidden" onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2_000_000) return void toast.error("Arquivo maior que 2 MB.");
                  setFormat(file.name.endsWith(".csv") ? "csv" : "json");
                  setText(await file.text());
                }} />
              </label></div>
            <Textarea rows={12} className="font-mono text-[12px]" value={text} onChange={(e) => setText(e.target.value)}
              placeholder={format === "json" ? '[{ "external_id": "mod1-aula1", "title": "…", "duration_minutes": 32, "url": "https://…", "tracks": ["direct"], "skills": ["mineracao"], "subject": "Mineração", "module": "Módulo 1", "prerequisites": [] }]' : "external_id,title,duration_minutes,url,tracks,skills,subject,module,prerequisites\nmod1-aula1,Título,32,https://…,direct,mineracao,Mineração,Módulo 1,"} />
          </div>
        )}
      </Dialog>
    </>
  );
}

export function SyncUniversityButton({ live }: { live: boolean }) {
  const [open, setOpen] = useState(false);
  const [regenerate, setRegenerate] = useState(true);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><RefreshCw size={15} /> Sincronizar University</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Sincronizar com a Aristocrata University"
        description={live ? "Lê a grade ao vivo da University 2027 com a conta de serviço." : "Sem conta de serviço configurada: usa a última leitura salva da grade (29/11/2026). Defina UNIVERSITY_EMAIL e UNIVERSITY_PASSWORD para ler ao vivo."}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button variant="primary" disabled={pending} onClick={() => start(async () => {
            const r = await syncUniversity(regenerate);
            if (!r.ok) { toast.error(r.error); return; }
            toast.success(`${r.created} aulas novas, ${r.updated} atualizadas${r.regenerated ? ` · ${r.regenerated} cronogramas refeitos` : ""}.`);
            if (r.errors.length) toast.warning(r.errors[0]);
            setOpen(false); router.refresh();
          })}>{pending && <Loader2 size={14} className="animate-spin" />} Sincronizar</Button></>}>
        <div className="space-y-3 text-[13px] text-fg-2">
          <p>Aulas com vídeo entram publicadas; as anunciadas ("atualizando") entram como rascunho e só vão para o cronograma quando o vídeo sair.</p>
          <p>Cada disciplina já vem marcada com o que resolve (dificuldades do diagnóstico), o nível e a trajetória. O motor usa isso para escolher a ordem de cada mentorado.</p>
          <label className="flex items-center gap-2.5 text-fg"><input type="checkbox" checked={regenerate} onChange={(e) => setRegenerate(e.target.checked)} className="h-4 w-4 accent-[#c8455c]" /> Refazer o cronograma de todos os mentorados agora</label>
          <p className="text-[12px] text-fg-3">Blocos já feitos, em andamento, travados ou criados por mentor/aluno são preservados.</p>
        </div>
      </Dialog>
    </>
  );
}
