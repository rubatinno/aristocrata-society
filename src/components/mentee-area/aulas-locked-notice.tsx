import { Lock } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/primitives";

export function AulasLockedNotice({ message, title = "Aulas em produção" }: { message: string; title?: string }) {
  return <Card><EmptyState icon={<Lock size={20} />} title={title} description={message} /></Card>;
}
