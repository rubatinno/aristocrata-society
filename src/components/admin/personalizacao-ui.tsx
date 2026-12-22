"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ChevronDown, Loader2, Plus, RefreshCcw, RotateCcw, Save, Trash2, X } from "lucide-react";
import { Badge, Button, Card, Field, Input, Select } from "@/components/ui/primitives";
import { aplicarEmTodosAction, resetSettingAction, saveSettingAction } from "@/app/admin/personalizacao-actions";
import type { DiagnosticoSettings, EtapasSettings, MenuSettings, RotinaSettings, SettingKey } from "@/lib/settings/schema";
import type { EtapaDef } from "@/lib/engine/etapas";
import { cn, WEEKDAYS_SHORT as WEEKDAYS } from "@/lib/utils";

/* ------------------------------------------------------------- comuns */

function useSave<K extends SettingKey>(key: K) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const save = (value: unknown, msg = "Salvo. Já vale para os próximos acessos.") => start(async () => {
    const r = await saveSettingAction(key, value as never);
    if (r.ok) { toast.success(msg); router.refresh(); } else toast.error(r.error);
  });
  const reset = () => start(async () => {
    const r = await resetSettingAction(key);
    if (r.ok) { toast.success("Padrão restaurado."); router.refresh(); } else toast.error(r.error);
  });
  return { pending, save, reset };
}

function SaveBar({ pending, dirty, onSave, onReset, customized, meta, extra }: {
  pending: boolean; dirty: boolean; onSave: () => void; onReset: () => void; customized: boolean; meta?: string | null; extra?: React.ReactNode;
}) {
  return (
    <div className="sticky bottom-3 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface/95 px-4 py-3 backdrop-blur">
      <div className="text-[12.5px] text-fg-3">
        {dirty ? <span className="text-gold-light">Alterações não salvas.</span> : customized ? (meta ?? "Personalizado.") : "Usando o padrão do sistema."}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {extra}
        {customized && <ConfirmButton variant="ghost" disabled={pending} onConfirm={onReset} confirmLabel="Descartar personalização?"><RotateCcw size={13} /> Restaurar padrão</ConfirmButton>}
        <Button variant="primary" size="sm" disabled={pending || !dirty} onClick={onSave}>{pending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Salvar</Button>
      </div>
    </div>
  );
}

/** Ação sensível: o primeiro clique pede confirmação na própria tela, o segundo executa. */
function ConfirmButton({ onConfirm, confirmLabel, children, variant = "outline", disabled, title }: {
  onConfirm: () => void; confirmLabel: string; children: React.ReactNode; variant?: "outline" | "ghost" | "danger"; disabled?: boolean; title?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return (
    <Button size="sm" variant={armed ? "danger" : variant} disabled={disabled} title={title}
      onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>
      {armed ? confirmLabel : children}
    </Button>
  );
}

function Check({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-[12.5px] transition-colors", on ? "border-gold/40 bg-gold-ghost text-fg" : "border-line bg-bg-2 text-fg-2 hover:border-[#3a3430]")}>
      <input type="checkbox" className="mt-0.5 accent-[var(--color-gold)]" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <span className="mt-0.5 block text-[11.5px] text-fg-3">{hint}</span>}</span>
    </label>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={cn("relative h-5 w-9 shrink-0 rounded-full border transition-colors", on ? "border-gold/50 bg-gold" : "border-line bg-elevated")}>
      <span className={cn("absolute top-0.5 h-3.5 w-3.5 rounded-full bg-ivory transition-all", on ? "left-[18px]" : "left-0.5")} />
    </button>
  );
}

const toggleIn = (arr: string[], v: string, on: boolean) => (on ? [...new Set([...arr, v])] : arr.filter((x) => x !== v));
const move = <T,>(arr: T[], i: number, d: -1 | 1) => {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const c = [...arr];
  [c[i], c[j]] = [c[j]!, c[i]!];
  return c;
};

/* ------------------------------------------------------------- etapas */

export interface CatalogOption { ext: string; title: string; where: string; minutes: number; published: boolean }

export function EtapasEditor({ initial, customized, meta, catalog, estrutura, skills, dificuldades }: {
  initial: EtapasSettings; customized: boolean; meta: string | null; catalog: CatalogOption[];
  estrutura: string[]; skills: [string, string][]; dificuldades: { value: string; label: string }[];
}) {
  const [v, setV] = useState<EtapasSettings>(initial);
  const [open, setOpen] = useState<string | null>(initial.lista[1]?.key ?? null);
  const { pending, save, reset } = useSave("etapas");
  const [applying, startApply] = useTransition();
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const byExt = useMemo(() => new Map(catalog.map((c) => [c.ext, c])), [catalog]);
  const usedIn = useMemo(() => {
    const m = new Map<string, string>();
    v.lista.forEach((e) => e.aulas.forEach((a) => { if (!m.has(a)) m.set(a, e.nome); }));
    return m;
  }, [v.lista]);
  const setEtapa = (i: number, patch: Partial<EtapaDef>) => setV((p) => ({ ...p, lista: p.lista.map((e, k) => (k === i ? { ...e, ...patch } : e)) }));

  const addEtapa = () => {
    const key = `etapa-${Date.now().toString(36).slice(-5)}`;
    setV((p) => ({ ...p, lista: [...p.lista, { key, nome: "Nova etapa", resumo: "", skills: [], difs: [], tem: [], temParcial: [], aulas: [], ativa: true }] }));
    setOpen(key);
  };

  return (
    <>
      <Card className="mb-4 p-5">
        <div className="mb-3 text-[14px] font-semibold">Como a defasagem vira modo</div>
        <p className="mb-4 text-[12.5px] text-fg-3">Cada etapa recebe uma defasagem de 0 a 100 para cada mentorado (autoavaliação, dificuldades, o que já tem montado e estágio). Os cortes abaixo decidem o modo. Etapas em revisão rápida vão para o fim da rotina.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prioridade a partir de" hint="Defasagem igual ou acima disso: a etapa vem completa e na frente." htmlFor="lp">
            <Input id="lp" type="number" min={1} max={100} value={v.limiares.prioridade} onChange={(e) => setV((p) => ({ ...p, limiares: { ...p.limiares, prioridade: Number(e.target.value) } }))} />
          </Field>
          <Field label="Reforço a partir de" hint="Entre este corte e o de prioridade: reforço. Abaixo: revisão rápida." htmlFor="lr">
            <Input id="lr" type="number" min={0} max={99} value={v.limiares.reforco} onChange={(e) => setV((p) => ({ ...p, limiares: { ...p.limiares, reforco: Number(e.target.value) } }))} />
          </Field>
        </div>
      </Card>

      <div className="space-y-3">
        {v.lista.map((e, i) => {
          const isOpen = open === e.key;
          const minutes = e.aulas.reduce((a, x) => a + (byExt.get(x)?.published ? byExt.get(x)!.minutes : 0), 0);
          const pub = e.aulas.filter((x) => byExt.get(x)?.published).length;
          return (
            <Card key={e.key} className={cn("overflow-hidden", e.ativa === false && "opacity-60")}>
              <div className="flex items-center gap-3 px-5 py-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line text-[12px] font-semibold text-fg-2">{i + 1}</span>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(isOpen ? null : e.key)}>
                  <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">{e.nome}
                    {e.fixa && <Badge tone="gold">Sempre primeiro</Badge>}
                    {e.ativa === false && <Badge>Desligada</Badge>}
                  </div>
                  <div className="mt-0.5 text-[12px] text-fg-3">{pub} aulas publicadas · {Math.round(minutes / 6) / 10} h{e.aulas.length > pub ? ` · ${e.aulas.length - pub} sem vídeo ainda` : ""}</div>
                </button>
                <div className="flex items-center gap-1">
                  <Switch on={e.ativa !== false} onChange={(on) => setEtapa(i, { ativa: on })} label="Etapa ligada" />
                  <Button variant="ghost" size="icon" aria-label="Subir" disabled={i === 0} onClick={() => setV((p) => ({ ...p, lista: move(p.lista, i, -1) }))}><ArrowUp size={14} /></Button>
                  <Button variant="ghost" size="icon" aria-label="Descer" disabled={i === v.lista.length - 1} onClick={() => setV((p) => ({ ...p, lista: move(p.lista, i, 1) }))}><ArrowDown size={14} /></Button>
                  <Button variant="ghost" size="icon" aria-label="Abrir" onClick={() => setOpen(isOpen ? null : e.key)}><ChevronDown size={15} className={cn("transition-transform", isOpen && "rotate-180")} /></Button>
                </div>
              </div>
              {isOpen && (
                <div className="space-y-5 border-t border-line px-5 py-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Nome" htmlFor={`n-${e.key}`}><Input id={`n-${e.key}`} value={e.nome} maxLength={60} onChange={(x) => setEtapa(i, { nome: x.target.value })} /></Field>
                    <Field label="Resumo (aparece para o mentorado)" htmlFor={`r-${e.key}`}><Input id={`r-${e.key}`} value={e.resumo} maxLength={200} onChange={(x) => setEtapa(i, { resumo: x.target.value })} /></Field>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Check on={!!e.fixa} onChange={(on) => setEtapa(i, { fixa: on })} label="Base da casa" hint="Sempre entra primeiro e como prioridade, para todo mundo." />
                    <Check on={!!e.baseValidada} onChange={(on) => setEtapa(i, { baseValidada: on })} label="Quem já validou oferta tende a ter" hint="Baixa a defasagem de quem já validou, é lucrativo ou está escalando." />
                  </div>
                  {!e.fixa && <>
                    <Group title="Competências da autoavaliação que medem esta etapa" hint="Nota baixa aumenta a defasagem.">
                      {skills.map(([k, label]) => <Check key={k} on={e.skills.includes(k)} onChange={(on) => setEtapa(i, { skills: toggleIn(e.skills, k, on) })} label={label} />)}
                    </Group>
                    <Group title="Dificuldades do diagnóstico que caem aqui" hint="A dificuldade nº 1 pesa mais que as outras.">
                      {dificuldades.map((d) => <Check key={d.value} on={e.difs.includes(d.value)} onChange={(on) => setEtapa(i, { difs: toggleIn(e.difs, d.value, on) })} label={d.label} />)}
                    </Group>
                    <Group title="Quem já tem isto montado praticamente pula a etapa" hint="Respostas de “O que você já possui estruturado?”.">
                      {estrutura.map((s) => <Check key={s} on={e.tem.includes(s)} onChange={(on) => setEtapa(i, { tem: toggleIn(e.tem, s, on), temParcial: (e.temParcial ?? []).filter((x) => x !== s) })} label={s} />)}
                    </Group>
                    <Group title="Resolve só parte da etapa">
                      {estrutura.map((s) => <Check key={s} on={(e.temParcial ?? []).includes(s)} onChange={(on) => setEtapa(i, { temParcial: toggleIn(e.temParcial ?? [], s, on), tem: e.tem.filter((x) => x !== s) })} label={s} />)}
                    </Group>
                  </>}
                  <AulasEditor aulas={e.aulas} onChange={(aulas) => setEtapa(i, { aulas })} catalog={catalog} byExt={byExt} usedIn={usedIn} self={e.nome} />
                  <div className="flex justify-end">
                    <ConfirmButton variant="danger" onConfirm={() => setV((p) => ({ ...p, lista: p.lista.filter((_, k) => k !== i) }))} confirmLabel="Clique de novo para excluir"><Trash2 size={13} /> Excluir etapa</ConfirmButton>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>
      <Button className="mt-3" variant="outline" onClick={addEtapa}><Plus size={14} /> Nova etapa</Button>

      <SaveBar pending={pending || applying} dirty={dirty} customized={customized} meta={meta} onSave={() => save(v, "Etapas salvas. Valem nas próximas rotinas geradas.")} onReset={reset}
        extra={!dirty && <ConfirmButton variant="outline" disabled={applying} confirmLabel="Refazer a rotina de todos?"
          title="Refaz a rotina de todos os mentorados com as etapas atuais. Blocos feitos, travados ou criados por pessoas ficam como estão."
          onConfirm={() => startApply(async () => { const r = await aplicarEmTodosAction(); if (!r.ok) toast.error(r.error);
            else if (r.failed.length) toast.warning(`Rotina refeita para ${r.regenerated}. Não deu para refazer: ${r.failed.join(", ")} (registrado no servidor).`);
            else toast.success(`Rotina refeita para ${r.regenerated} mentorado(s).`); })}>
          {applying ? <Loader2 size={13} className="animate-spin" /> : <RefreshCcw size={13} />} Aplicar em todos agora</ConfirmButton>} />
    </>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[12.5px] font-semibold text-fg-2">{title}</div>
      {hint && <div className="mb-2 text-[11.5px] text-fg-3">{hint}</div>}
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </div>
  );
}

function AulasEditor({ aulas, onChange, catalog, byExt, usedIn, self }: {
  aulas: string[]; onChange: (a: string[]) => void; catalog: CatalogOption[]; byExt: Map<string, CatalogOption>; usedIn: Map<string, string>; self: string;
}) {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    return catalog.filter((c) => !aulas.includes(c.ext) && (c.title.toLowerCase().includes(t) || c.where.toLowerCase().includes(t) || c.ext.includes(t))).slice(0, 12);
  }, [q, catalog, aulas]);
  return (
    <div>
      <div className="mb-1 text-[12.5px] font-semibold text-fg-2">Aulas, na ordem em que entram</div>
      <div className="mb-2 text-[11.5px] text-fg-3">Dentro da mesma disciplina, cada aula só libera depois da anterior. Aulas sem vídeo ficam guardadas e entram quando forem publicadas.</div>
      <ol className="divide-y divide-line-soft rounded-xl border border-line">
        {aulas.map((ext, k) => {
          const c = byExt.get(ext);
          return (
            <li key={ext} className="flex items-center gap-2 px-3 py-2 text-[12.5px]">
              <span className="w-6 text-right text-fg-3 num">{k + 1}</span>
              <div className="min-w-0 flex-1">
                <div className={cn("truncate", !c && "text-bad")}>{c?.title ?? `${ext} (não está no catálogo)`}</div>
                {c && <div className="truncate text-[11px] text-fg-3">{c.where} · {c.minutes} min{!c.published && " · sem vídeo ainda"}</div>}
              </div>
              <Button variant="ghost" size="icon" aria-label="Subir" disabled={k === 0} onClick={() => onChange(move(aulas, k, -1))}><ArrowUp size={13} /></Button>
              <Button variant="ghost" size="icon" aria-label="Descer" disabled={k === aulas.length - 1} onClick={() => onChange(move(aulas, k, 1))}><ArrowDown size={13} /></Button>
              <Button variant="ghost" size="icon" aria-label="Tirar da etapa" onClick={() => onChange(aulas.filter((x) => x !== ext))}><X size={13} /></Button>
            </li>
          );
        })}
        {!aulas.length && <li className="px-3 py-3 text-[12.5px] text-fg-3">Nenhuma aula ainda.</li>}
      </ol>
      <div className="relative mt-2">
        <Input placeholder="Buscar aula do catálogo para adicionar…" value={q} onChange={(e) => setQ(e.target.value)} />
        {results.length > 0 && (
          <div className="absolute inset-x-0 top-11 z-20 max-h-72 overflow-auto rounded-xl border border-line bg-elevated p-1 shadow-xl">
            {results.map((c) => {
              const other = usedIn.get(c.ext);
              return (
                <button key={c.ext} type="button" className="block w-full rounded-lg px-3 py-2 text-left text-[12.5px] hover:bg-hover"
                  onClick={() => { onChange([...aulas, c.ext]); setQ(""); }}>
                  <div className="truncate">{c.title}</div>
                  <div className="truncate text-[11px] text-fg-3">{c.where} · {c.minutes} min{!c.published && " · sem vídeo ainda"}{other && other !== self ? ` · já está em ${other}` : ""}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------- diagnóstico */

export function DiagnosticoEditor({ initial, customized, meta }: { initial: DiagnosticoSettings; customized: boolean; meta: string | null }) {
  const [v, setV] = useState<DiagnosticoSettings>(initial);
  const [novo, setNovo] = useState("");
  const { pending, save, reset } = useSave("diagnostico");
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const isEx = (a: string, b: string) => v.exclusivos.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const rename = (i: number, label: string) => setV((p) => {
    const old = p.estrutura[i]!;
    return { ...p, estrutura: p.estrutura.map((s, k) => (k === i ? label : s)), exclusivos: p.exclusivos.map(([a, b]) => [a === old ? label : a, b === old ? label : b] as [string, string]) };
  });
  return (
    <>
      <Card className="mb-4 p-5">
        <div className="text-[14px] font-semibold">O que você já possui estruturado?</div>
        <p className="mb-4 mt-1 text-[12.5px] text-fg-3">Opções da pergunta. Cada uma pode marcar etapas como resolvidas (em Etapas da rotina). Trocar o texto de uma opção não muda o que os mentorados já responderam: refaça a ligação com as etapas se renomear.</p>
        <div className="space-y-2">
          {v.estrutura.map((s, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input value={s} maxLength={80} onChange={(e) => rename(i, e.target.value)} />
              <Button variant="ghost" size="icon" aria-label="Subir" disabled={i === 0} onClick={() => setV((p) => ({ ...p, estrutura: move(p.estrutura, i, -1) }))}><ArrowUp size={13} /></Button>
              <Button variant="ghost" size="icon" aria-label="Descer" disabled={i === v.estrutura.length - 1} onClick={() => setV((p) => ({ ...p, estrutura: move(p.estrutura, i, 1) }))}><ArrowDown size={13} /></Button>
              <Button variant="ghost" size="icon" aria-label="Remover" onClick={() => setV((p) => ({ ...p, estrutura: p.estrutura.filter((_, k) => k !== i), exclusivos: p.exclusivos.filter(([a, b]) => a !== s && b !== s) }))}><Trash2 size={13} /></Button>
            </div>
          ))}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = novo.trim(); if (t.length >= 2 && !v.estrutura.includes(t)) { setV((p) => ({ ...p, estrutura: [...p.estrutura, t] })); setNovo(""); } }}>
            <Input placeholder="Nova opção" value={novo} maxLength={80} onChange={(e) => setNovo(e.target.value)} />
            <Button type="submit" variant="outline"><Plus size={14} /> Adicionar</Button>
          </form>
        </div>
        {v.estrutura.length > 1 && <>
          <div className="mb-1 mt-5 text-[12.5px] font-semibold text-fg-2">Opções que não combinam</div>
          <div className="mb-2 text-[11.5px] text-fg-3">Marcar uma desmarca a outra.</div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {v.estrutura.flatMap((a, i) => v.estrutura.slice(i + 1).map((b) => (
              <Check key={`${a}|${b}`} on={isEx(a, b)} label={`${a}  ×  ${b}`}
                onChange={(on) => setV((p) => ({ ...p, exclusivos: on ? [...p.exclusivos, [a, b]] : p.exclusivos.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a))) }))} />
            )))}
          </div>
        </>}
      </Card>

      <Card className="p-5">
        <div className="text-[14px] font-semibold">Em quais áreas você sente mais dificuldade?</div>
        <p className="mb-4 mt-1 text-[12.5px] text-fg-3">O texto e a visibilidade de cada opção. A lista em si é fixa porque o motor da rotina lê cada uma (dificuldade → etapa e aulas).</p>
        <div className="space-y-2">
          {v.dificuldades.map((d, i) => (
            <div key={d.value} className="flex items-center gap-3">
              <Switch on={d.ativa} onChange={(on) => setV((p) => ({ ...p, dificuldades: p.dificuldades.map((x, k) => (k === i ? { ...x, ativa: on } : x)) }))} label={`Mostrar ${d.label}`} />
              <Input value={d.label} maxLength={80} className={cn(!d.ativa && "opacity-50")} onChange={(e) => setV((p) => ({ ...p, dificuldades: p.dificuldades.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) }))} />
            </div>
          ))}
        </div>
      </Card>
      <SaveBar pending={pending} dirty={dirty} customized={customized} meta={meta} onSave={() => save(v, "Diagnóstico salvo. Vale para quem responder a partir de agora.")} onReset={reset} />
    </>
  );
}

/* ------------------------------------------------------ rotina padrão */

const PERIOD_LABEL: Record<string, string> = { morning: "Manhã", afternoon: "Tarde", night: "Noite", dawn: "Madrugada", variable: "Horários variáveis" };
const toHHMM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fromHHMM = (s: string) => { const [h, m] = s.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };

export function RotinaEditor({ initial, customized, meta }: { initial: RotinaSettings; customized: boolean; meta: string | null }) {
  const [v, setV] = useState<RotinaSettings>(initial);
  const { pending, save, reset } = useSave("rotina");
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  return (
    <>
      <Card className="mb-4 p-5">
        <div className="text-[14px] font-semibold">Tempo por dia</div>
        <p className="mb-4 mt-1 text-[12.5px] text-fg-3">O diagnóstico pergunta “Quanto tempo por dia você tem para a sua rotina?”. Marque as opções que aparecem para o mentorado. A rotina dele é montada dentro do tempo escolhido.</p>
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 16 }, (_, i) => (i < 8 ? (i + 1) * 30 : (i - 3) * 60)).map((m) => {
            const on = (v.opcoesMinutos ?? []).includes(m);
            return (
              <button key={m} type="button" onClick={() => setV((p) => ({ ...p, opcoesMinutos: on ? p.opcoesMinutos.filter((x) => x !== m) : [...p.opcoesMinutos, m].sort((a, b) => a - b) }))}
                className={cn("h-9 rounded-lg border px-3 text-[12.5px] transition-colors", on ? "border-gold/50 bg-gold-ghost text-fg" : "border-line bg-bg-2 text-fg-3 hover:text-fg")}>{m % 60 ? (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60}`) : `${m / 60}h`}</button>
            );
          })}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Padrão para quem não respondeu" hint="Vale para diagnósticos antigos, sem essa resposta." htmlFor="mpd">
            <Select id="mpd" value={v.minutosPorDia} onChange={(e) => setV((p) => ({ ...p, minutosPorDia: Number(e.target.value) }))}>
              {Array.from({ length: 24 }, (_, i) => (i + 1) * 30).map((m) => <option key={m} value={m}>{m % 60 ? `${Math.floor(m / 60)}h30` : `${m / 60}h`}</option>)}
            </Select>
          </Field>
        </div>
        <div className="mb-2 mt-5 text-[12.5px] font-semibold text-fg-2">Dias da semana</div>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((d, i) => (
            <button key={i} type="button" onClick={() => setV((p) => ({ ...p, dias: p.dias.includes(i) ? p.dias.filter((x) => x !== i) : [...p.dias, i].sort() }))}
              className={cn("h-9 rounded-lg border px-3 text-[12.5px] transition-colors", v.dias.includes(i) ? "border-gold/50 bg-gold-ghost text-fg" : "border-line bg-bg-2 text-fg-3 hover:text-fg")}>{d}</button>
          ))}
        </div>
      </Card>
      <Card className="p-5">
        <div className="text-[14px] font-semibold">Janela por período produtivo</div>
        <p className="mb-4 mt-1 text-[12.5px] text-fg-3">O diagnóstico pergunta em que período a pessoa rende mais. A rotina dela é montada dentro desta janela.</p>
        <div className="space-y-2">
          {Object.entries(PERIOD_LABEL).map(([k, label]) => {
            const [a, b] = v.janelas[k] ?? [1140, 1380];
            return (
              <div key={k} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 text-[13px]">
                <span className="text-fg-2">{label}</span>
                <Input type="time" className="w-28" value={toHHMM(a)} onChange={(e) => setV((p) => ({ ...p, janelas: { ...p.janelas, [k]: [fromHHMM(e.target.value), b] } }))} />
                <span className="text-fg-3">às</span>
                <Input type="time" className="w-28" value={toHHMM(b)} onChange={(e) => setV((p) => ({ ...p, janelas: { ...p.janelas, [k]: [a, fromHHMM(e.target.value) || 1440] } }))} />
              </div>
            );
          })}
        </div>
      </Card>
      <SaveBar pending={pending} dirty={dirty} customized={customized} meta={meta} onSave={() => save(v, "Rotina padrão salva. Vale para os próximos diagnósticos.")} onReset={reset} />
    </>
  );
}

/* ------------------------------------------------- menu do mentorado */

export function MenuEditor({ initial, customized, meta, sections, fixos }: {
  initial: MenuSettings; customized: boolean; meta: string | null; sections: { title: string; items: { label: string; href: string }[] }[]; fixos: string[];
}) {
  const [v, setV] = useState<MenuSettings>(initial);
  const { pending, save, reset } = useSave("menu");
  const dirty = JSON.stringify([...v.ocultos].sort()) !== JSON.stringify([...initial.ocultos].sort());
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        {sections.map((s) => (
          <Card key={s.title} className="p-5">
            <div className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">{s.title}</div>
            <div className="space-y-2.5">
              {s.items.map((it) => {
                const fixo = fixos.includes(it.href);
                const on = !v.ocultos.includes(it.href);
                return (
                  <div key={it.href} className="flex items-center justify-between gap-3 text-[13px]">
                    <span className={cn(!on && "text-fg-3 line-through")}>{it.label}</span>
                    {fixo ? <span className="text-[11.5px] text-fg-3">sempre visível</span>
                      : <Switch on={on} label={`Mostrar ${it.label}`} onChange={(show) => setV((p) => ({ ocultos: show ? p.ocultos.filter((h) => h !== it.href) : [...p.ocultos, it.href] }))} />}
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
      <SaveBar pending={pending} dirty={dirty} customized={customized} meta={meta} onSave={() => save(v, "Menu salvo.")} onReset={reset} />
    </>
  );
}

