"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Loader2, Pencil, Pin, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { deleteRecord, saveRecord } from "@/app/app/workspace-actions";
import { MODULES, brl, resolveDefault, type FieldDef, type ModuleKey } from "@/lib/workspace/modules";
import { cn, fmtDateShort } from "@/lib/utils";

export type RecordRow = { id: string } & Record<string, unknown>;

function RecordForm({ moduleKey, initial, onDone }: { moduleKey: ModuleKey; initial?: RecordRow; onDone: () => void }) {
  const mod = MODULES[moduleKey];
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const value = (f: FieldDef) => {
    const v = initial ? initial[f.name] : resolveDefault(f);
    if (f.type === "money") return v == null ? "" : initial ? Number(v) / 100 : Number(v);
    return v ?? "";
  };
  return (
    <form className="grid grid-cols-2 gap-3" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const values: Record<string, unknown> = {};
      for (const f of mod.fields) {
        const raw = fd.get(f.name);
        if (f.type === "checkbox") values[f.name] = raw === "on";
        else if (f.type === "money" || f.type === "number") values[f.name] = raw === "" || raw == null ? null : Number(raw);
        else if (f.type === "select" || f.type === "date") values[f.name] = raw ? String(raw) : null;
        else values[f.name] = String(raw ?? "");
      }
      start(async () => {
        const r = await saveRecord(moduleKey, initial?.id ?? null, values);
        if (r.ok) { toast.success("Salvo."); onDone(); router.refresh(); }
        else setError(r.error);
      });
    }}>
      {mod.fields.map((f, i) => {
        const id = `${moduleKey}-${f.name}`;
        const span = f.half ? "col-span-2 sm:col-span-1" : "col-span-2";
        if (f.type === "checkbox") {
          return (
            <label key={f.name} className={cn(span, "flex items-center gap-2.5 self-end pb-2.5 text-[13px] text-fg-2")}>
              <input type="checkbox" name={f.name} defaultChecked={Boolean(value(f))} className="h-4 w-4 accent-[#c8455c]" /> {f.label}
            </label>
          );
        }
        return (
          <div key={f.name} className={span}>
            <Field label={f.label} htmlFor={id} hint={f.hint}>
              {f.type === "textarea" ? <Textarea id={id} name={f.name} rows={f.name === "body" ? 8 : 3} maxLength={f.max} defaultValue={String(value(f))} placeholder={f.placeholder} className="min-h-0" />
                : f.type === "select" ? <Select id={id} name={f.name} defaultValue={String(value(f))}>{!f.required && <option value="">—</option>}{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
                : <Input id={id} name={f.name} autoFocus={i === 0 && !initial}
                    type={f.type === "money" || f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "url" ? "url" : "text"}
                    step={f.type === "money" ? "0.01" : undefined} min={f.min} max={f.type === "number" ? f.max : undefined}
                    maxLength={f.type === "text" || f.type === "url" ? f.max : undefined} required={f.required}
                    defaultValue={value(f) as string | number} placeholder={f.placeholder} />}
            </Field>
          </div>
        );
      })}
      {error && <p className="col-span-2 text-[12.5px] text-bad">{error}</p>}
      <div className="col-span-2 flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>
        <Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Salvar</Button>
      </div>
    </form>
  );
}

export function NewRecordButton({ moduleKey }: { moduleKey: ModuleKey }) {
  const [open, setOpen] = useState(false);
  const mod = MODULES[moduleKey];
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> {mod.newLabel}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={mod.newLabel} wide={mod.fields.length > 4}>
        {open && <RecordForm moduleKey={moduleKey} onDone={() => setOpen(false)} />}
      </Dialog>
    </>
  );
}

function display(f: FieldDef, v: unknown): React.ReactNode {
  if (v == null || v === "" || v === false) return null;
  if (f.type === "money") return brl(Number(v));
  if (f.type === "date") return fmtDateShort(String(v));
  if (f.type === "select") return f.options!.find((o) => o.value === v)?.label ?? String(v);
  if (f.type === "url") return <a href={String(v)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gold-light hover:underline">Abrir link <ExternalLink size={11} /></a>;
  if (f.type === "number") return String(v);
  return String(v);
}

export function RecordCards({ moduleKey, records, title, extra }: {
  moduleKey: ModuleKey; records: RecordRow[]; title?: (r: RecordRow) => React.ReactNode; extra?: (r: RecordRow) => React.ReactNode;
}) {
  const mod = MODULES[moduleKey];
  const [editing, setEditing] = useState<RecordRow | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const badge = mod.fields.find((f) => f.name === mod.badgeField);
  const shortFields = mod.fields.filter((f) => f.name !== mod.titleField && f.name !== mod.badgeField && f.type !== "textarea" && f.type !== "checkbox");
  const longFields = mod.fields.filter((f) => f.type === "textarea");
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {records.map((r) => {
          const b = badge ? r[badge.name] : null;
          const tone = badge?.options?.find((o) => o.value === b)?.tone ?? "neutral";
          return (
            <Card key={r.id} className="group flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[15px] font-semibold leading-snug">
                    {r.pinned === true && <Pin size={13} className="shrink-0 text-gold" aria-label="Fixada" />}
                    <span className="break-words">{title ? title(r) : String(r[mod.titleField] ?? "")}</span>
                  </div>
                  {b != null && b !== "" && <Badge tone={tone} className="mt-2">{display(badge!, b)}</Badge>}
                </div>
                <div className="flex shrink-0 gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                  <button onClick={() => setEditing(r)} aria-label="Editar" className="rounded-lg p-1.5 text-fg-3 hover:bg-hover hover:text-fg"><Pencil size={14} /></button>
                  <button disabled={pending} aria-label="Excluir" className="rounded-lg p-1.5 text-fg-3 hover:bg-hover hover:text-bad"
                    onClick={() => start(async () => { const x = await deleteRecord(moduleKey, r.id); if (x.ok) { toast.success("Excluído."); router.refresh(); } else toast.error(x.error); })}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              {shortFields.some((f) => display(f, r[f.name]) != null) && (
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px]">
                  {shortFields.map((f) => {
                    const d = display(f, r[f.name]);
                    return d == null ? null : <div key={f.name} className="min-w-0"><dt className="text-fg-3">{f.label.replace(/ \(.+\)$/, "").replace(", se tiver", "")}</dt><dd className="truncate text-fg">{d}</dd></div>;
                  })}
                </dl>
              )}
              {longFields.map((f) => r[f.name] ? (
                <div key={f.name} className="mt-4">
                  {longFields.length > 1 && <div className="mb-1 text-[11.5px] uppercase tracking-[0.1em] text-fg-3">{f.label}</div>}
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-fg-2 line-clamp-6">{String(r[f.name])}</p>
                </div>
              ) : null)}
              {extra?.(r)}
            </Card>
          );
        })}
      </div>
      <Dialog open={editing != null} onClose={() => setEditing(null)} title={`Editar ${mod.singular}`} wide={mod.fields.length > 4}>
        {editing && <RecordForm moduleKey={moduleKey} initial={editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}
