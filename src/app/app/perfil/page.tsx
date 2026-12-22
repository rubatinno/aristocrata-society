import { requireStudent } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { AvatarForm, PasswordForm, ProfileForm } from "@/components/settings/settings-forms";

export const metadata = { title: "Meu perfil" };

export default async function ProfilePage() {
  const user = await requireStudent();
  return (
    <>
      <PageHeader title="Meu perfil" description="Seus dados de acesso e preferências." />
      <div className="max-w-3xl space-y-5">
        <AvatarForm fullName={user.fullName} avatarUrl={user.avatarUrl} />
        <ProfileForm fullName={user.fullName} email={user.email} timezone={user.timezone} />
        <PasswordForm />
      </div>
    </>
  );
}
