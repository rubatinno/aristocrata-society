import { requireAdmin } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Avatar, Badge, Card, PageHeader } from "@/components/ui/primitives";
import { NewStaffButton, RemoveStaffButton, ResendInviteButton } from "@/components/admin/people-forms";
import { verComo } from "@/app/admin/paridade-actions";
import { Button } from "@/components/ui/primitives";
import { isOwner } from "@/lib/mentorias/dono";
import { relativeTime } from "@/lib/utils";

export const metadata = { title: "Equipe" };
const ROLE: Record<string, string> = { superadmin: "Superadmin", mentor: "Mentor", specialist: "Especialista" };

export default async function TeamPage() {
  const admin = await requireAdmin();
  const team = await asUser(admin.id, (tx) => tx.q<{ id: string; full_name: string; email: string; status: string; last_seen_at: Date | null; roles: string[]; students: number }>(
    `select p.id, p.full_name, p.email, p.status, p.last_seen_at, array_agg(r.role::text order by r.role) as roles,
            (select count(*)::int from mentor_assignments a where a.mentor_id = p.id and a.active) as students
       from profiles p join user_roles r on r.user_id = p.id and r.role <> 'student'
      where p.deleted_at is null group by p.id order by p.full_name`));
  return (
    <>
      <PageHeader title="Equipe" description="Mentores, especialistas e administradores. Mentores veem apenas os mentorados atribuídos a eles." actions={<NewStaffButton />} />
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line-soft">
          {team.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-4 px-6 py-4">
              <Avatar name={t.full_name} size={38} />
              <div className="min-w-0 flex-1"><div className="text-[14px] font-medium">{t.full_name}</div><div className="text-[12.5px] text-fg-3">{t.email} · último acesso {relativeTime(t.last_seen_at)}</div></div>
              <div className="flex gap-1.5">{t.roles.map((r) => <Badge key={r} tone={r === "superadmin" ? "gold" : "neutral"}>{ROLE[r]}</Badge>)}</div>
              {t.status === "invited" ? <ResendInviteButton userId={t.id} /> : t.status === "suspended" ? <Badge tone="bad">Suspenso</Badge> : null}
              {t.id !== admin.id && t.status === "active" && <form action={verComo}><input type="hidden" name="email" value={t.email} /><Button size="sm" variant="outline">Ver como</Button></form>}
              {t.id !== admin.id && !isOwner({ id: t.id }) && <RemoveStaffButton userId={t.id} name={t.full_name} roles={t.roles} />}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
