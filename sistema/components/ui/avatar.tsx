"use client";

import { useState } from "react";
import Image from "next/image";

import { enderecoDaFoto, inicialDoNome } from "@/lib/barbearia/foto";
import { cn } from "@/lib/utils";

const TAMANHOS = {
  /** Dentro de lista e de seletor. */
  pequeno: { classe: "size-6 text-xs", px: 24 },
  medio: { classe: "size-9 text-base", px: 36 },
  grande: { classe: "size-24 text-4xl", px: 96 },
};

/**
 * A foto do barbeiro, ou a inicial do nome. O mesmo em todas as telas.
 *
 * Enfeite para o leitor de tela: o nome está sempre escrito ao lado, e
 * anunciá-lo duas vezes atrapalha.
 */
export function Avatar({
  nome,
  foto,
  tamanho = "medio",
  className,
}: {
  nome: string;
  /** Caminho no bucket. */
  foto?: string | null;
  tamanho?: keyof typeof TAMANHOS;
  className?: string;
}) {
  const { classe, px } = TAMANHOS[tamanho];
  const endereco = enderecoDaFoto(foto);
  // Guarda QUAL falhou, e não um sim/não: a foto nova tenta de novo.
  const [falhou, setFalhou] = useState<string | null>(null);

  return (
    <span
      aria-hidden="true"
      data-slot="avatar"
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-secondary font-semibold text-secondary-foreground select-none",
        classe,
        className,
      )}
    >
      {endereco && endereco !== falhou ? (
        <Image
          src={endereco}
          alt=""
          width={px}
          height={px}
          unoptimized
          className="size-full object-cover"
          onError={() => setFalhou(endereco)}
        />
      ) : (
        inicialDoNome(nome)
      )}
    </span>
  );
}
