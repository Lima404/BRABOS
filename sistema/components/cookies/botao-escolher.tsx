"use client";

import { Cookie } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CATEGORIAS } from "@/lib/cookies/categorias";
import { abrirEscolha, useEscolha } from "@/lib/cookies/consentimento";

/** Rever a escolha a qualquer momento, e ver o que está valendo. */
export function BotaoEscolherCookies() {
  const escolha = useEscolha();

  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={abrirEscolha}>
        <Cookie aria-hidden="true" />
        Escolher cookies
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {escolha.estado === "feita"
          ? escolha.aceitas.length === 0
            ? "Neste navegador: só os necessários."
            : `Neste navegador: os necessários, mais ${CATEGORIAS.filter((c) =>
                escolha.aceitas.includes(c.id),
              )
                .map((c) => c.titulo.toLowerCase())
                .join(" e ")}.`
          : escolha.estado === "pendente"
            ? "Neste navegador: você ainda não escolheu, então só os necessários."
            : " "}
      </p>
    </div>
  );
}
