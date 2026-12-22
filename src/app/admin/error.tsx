"use client";

import { Button } from "@/components/ui/primitives";

export default function ErrorView({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <div className="text-[15px] font-medium">Algo não carregou como deveria.</div>
      <p className="mt-2 text-[13px] text-fg-3">O erro foi registrado no servidor. Tente de novo; se persistir, avise a equipe.</p>
      <Button className="mt-6" onClick={reset}>Tentar novamente</Button>
    </div>
  );
}
