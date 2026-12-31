import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { FormularioPerfil } from "@/components/perfil/formulario-perfil";
import { obterSessao } from "@/lib/conta";

export const metadata: Metadata = { title: "Meu perfil" };

/** Só do barbeiro com conta própria (0052). A dona tem a tela Barbearia. */
export default async function PerfilPage() {
  const { barbeiro, barbearia } = await obterSessao();
  if (!barbeiro) redirect("/agenda");

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Meu perfil</h1>
        <p className="text-muted-foreground">Barbeiro na {barbearia?.nome}</p>
      </div>
      <FormularioPerfil barbeiro={barbeiro} />
    </div>
  );
}
