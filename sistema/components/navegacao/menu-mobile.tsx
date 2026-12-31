"use client";

import { useState } from "react";
import { Menu } from "lucide-react";

import { LinksLegais } from "@/components/legal/links-legais";
import { ListaRotas } from "@/components/navegacao/lista-rotas";
import { SeletorDePerfil } from "@/components/navegacao/seletor-de-perfil";
import { Logo } from "@/components/marca/logo";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { Perfil } from "@/lib/conta";

/**
 * Menu do celular. Some no desktop, onde a sidebar fica fixa.
 *
 * Usa Sheet (Radix Dialog por baixo): traz prisao de foco, fechar no Esc e
 * `aria-modal` de graca. Um `<div>` com `translate-x` faria a animacao, mas
 * deixaria o leitor de tela navegando pela pagina atras do menu aberto.
 */
export function MenuMobile({
  logado,
  admin = false,
  barbeiroId,
  perfis,
  nomeBarbearia,
}: {
  logado: boolean;
  admin?: boolean;
  barbeiroId?: string;
  perfis: Perfil[];
  nomeBarbearia?: string;
}) {
  const [aberto, setAberto] = useState(false);

  // Sem sessao nao ha o que navegar — o hamburguer nem aparece.
  if (!logado) return null;

  return (
    <Sheet open={aberto} onOpenChange={setAberto}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Abrir menu"
          className="lg:hidden"
        >
          <Menu className="size-6" />
        </Button>
      </SheetTrigger>

      <SheetContent side="left" className="w-[17rem] overflow-y-auto p-0">
        <SheetHeader className="border-b border-border p-4 text-left">
          <SheetTitle asChild>
            <span className="flex items-center">
              <Logo largura={124} />
              <span className="sr-only">BARBOS — menu de navegação</span>
            </span>
          </SheetTitle>
          <SheetDescription className="truncate">
            {nomeBarbearia ?? "Navegação do sistema"}
          </SheetDescription>
        </SheetHeader>

        <SeletorDePerfil perfis={perfis} atual={barbeiroId} className="px-3 pt-3" />

        {/* Fecha ao navegar: menu aberto por cima da tela nova confunde. */}
        <ListaRotas
          className="p-3"
          logado={logado}
          admin={admin}
          barbeiro={Boolean(barbeiroId)}
          aoNavegar={() => setAberto(false)}
        />

        <LinksLegais className="mt-auto border-t border-border px-4 py-2" />
      </SheetContent>
    </Sheet>
  );
}
