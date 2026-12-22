"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { saveUniversityConfig } from "@/app/admin/actions";

export function UniversityConfigForm({ method, baseUrl, notes }: { method: string; baseUrl: string; notes: string }) {
  const [m, setM] = useState(method || "json");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form className="mt-4 space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      start(async () => {
        const r = await saveUniversityConfig({ method: m, baseUrl: String(f.get("baseUrl") ?? ""), notes: String(f.get("notes") ?? "") });
        if (r.ok) { toast.success("Configuração salva."); router.refresh(); } else toast.error(r.error);
      });
    }}>
      <Field label="Método de integração" htmlFor="u-m">
        <Select id="u-m" value={m} onChange={(e) => setM(e.target.value)}>
          <option value="json">Importação JSON</option><option value="csv">Importação CSV</option><option value="manual">Cadastro manual</option>
          <option value="api">API REST (aguarda documentação)</option><option value="webhook">Webhooks (aguarda documentação)</option><option value="database">Banco autorizado (aguarda documentação)</option>
        </Select>
      </Field>
      {["api", "webhook", "database"].includes(m) && <Field label="URL base (https)" htmlFor="u-b" hint="O token fica só na variável de ambiente UNIVERSITY_API_TOKEN do servidor."><Input id="u-b" name="baseUrl" defaultValue={baseUrl} placeholder="https://" /></Field>}
      <Field label="Observações" htmlFor="u-n"><Textarea id="u-n" name="notes" rows={2} className="min-h-0" defaultValue={notes} /></Field>
      <div className="flex justify-end"><Button type="submit" variant="primary" size="sm" disabled={pending}>{pending && <Loader2 size={13} className="animate-spin" />} Salvar</Button></div>
    </form>
  );
}
