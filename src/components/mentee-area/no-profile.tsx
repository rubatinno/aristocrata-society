import { Card, EmptyState } from "@/components/ui/primitives";

export function NoMenteeProfile() {
  return <Card><EmptyState title="Sua conta ainda não está ligada à mentoria" description="Avise a equipe para liberar este acesso." /></Card>;
}
