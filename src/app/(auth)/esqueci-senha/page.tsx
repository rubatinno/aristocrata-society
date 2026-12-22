import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ResetRequestForm } from "@/components/auth/forms";

export const metadata = { title: "Recuperar senha" };

export default function ForgotPage() {
  return (
    <>
      <Link href="/login" className="inline-flex items-center gap-1.5 text-[12.5px] text-fg-3 hover:text-fg mb-8 transition-colors"><ArrowLeft size={14} /> Voltar</Link>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em]">Recuperar acesso</h1>
      <p className="mt-1.5 mb-8 text-[13.5px] text-fg-2">Enviaremos um link de uso único, válido por 2 horas.</p>
      <ResetRequestForm />
    </>
  );
}
