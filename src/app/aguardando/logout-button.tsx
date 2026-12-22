"use client";

import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/(auth)/actions";

export function LogoutButton() {
  return (
    <form action={logoutAction}>
      <button type="submit" className="flex items-center gap-1.5 text-[12.5px] text-fg-3 transition-colors hover:text-fg"><LogOut size={14} /> Sair</button>
    </form>
  );
}
