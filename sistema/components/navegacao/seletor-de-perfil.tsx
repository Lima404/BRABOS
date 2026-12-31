"use client";

import { useTransition } from "react";

import { trocarPerfil } from "@/app/(sistema)/perfil/acoes";
import {
  Select,
  SelectConteudo,
  SelectGatilho,
  SelectItem,
  SelectValor,
} from "@/components/ui/select";
import type { Perfil } from "@/lib/conta";
import { cn } from "@/lib/utils";

/**
 * Para a conta que tem mais de um vínculo (0052): dona de uma barbearia e
 * barbeiro em outra, por exemplo. Com um só, não aparece.
 */
export function SeletorDePerfil({
  perfis,
  atual,
  className,
}: {
  perfis: Perfil[];
  /** O barbeiro em uso. Ausente = a própria barbearia. */
  atual?: string;
  className?: string;
}) {
  const [trocando, iniciar] = useTransition();
  if (perfis.length < 2) return null;

  return (
    <div className={cn(className)}>
      <Select
        value={atual ?? "barbearia"}
        disabled={trocando}
        onValueChange={(id) => iniciar(() => trocarPerfil(id))}
      >
        <SelectGatilho aria-label="Perfil em uso">
          <SelectValor />
        </SelectGatilho>
        <SelectConteudo>
          {perfis.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.id === "barbearia" ? p.nome : `Barbeiro · ${p.nome}`}
            </SelectItem>
          ))}
        </SelectConteudo>
      </Select>
    </div>
  );
}
