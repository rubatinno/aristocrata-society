"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/primitives";

/** Abre a impressão do navegador (dá para salvar em PDF). */
export function PrintButton() {
  return <Button variant="outline" size="sm" onClick={() => window.print()}><Printer size={13} /> Imprimir / PDF</Button>;
}
