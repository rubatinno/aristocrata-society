import { requireStudent } from "@/lib/auth/session";
import { FocusModePage } from "@/components/student/focus-mode";

export const metadata = { title: "Modo foco" };

export default async function FocusPage() {
  const user = await requireStudent();
  return <FocusModePage timezone={user.timezone} />;
}
