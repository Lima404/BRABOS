import type { Metadata } from "next";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";

import { listarBarbeariasDoPainel, listarConvites } from "@/app/(sistema)/admin/acoes";
import { ListaDeBarbearias } from "@/components/admin/lista-barbearias";
import { dadosOuErro } from "@/lib/consulta";
import { envioLigado } from "@/lib/email/resend";
import { chaves, obterQueryClient } from "@/lib/query";

export const metadata: Metadata = { title: "Barbearias · Painel Admin" };

/** Prefetch + HydrationBoundary, como as outras telas do sistema. */
export default async function BarbeariasDoPainel() {
  const queryClient = obterQueryClient();

  await Promise.all([
    queryClient.prefetchQuery({
      queryKey: chaves.admin.barbearias,
      queryFn: () => dadosOuErro(listarBarbeariasDoPainel()),
    }),
    queryClient.prefetchQuery({
      queryKey: chaves.admin.convites,
      queryFn: () => dadosOuErro(listarConvites()),
    }),
  ]);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ListaDeBarbearias envioLigado={envioLigado()} />
    </HydrationBoundary>
  );
}
