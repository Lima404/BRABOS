import Link from "next/link";

import { LinksLegais } from "@/components/legal/links-legais";
import { ListaRotas } from "@/components/navegacao/lista-rotas";
import { SeletorDePerfil } from "@/components/navegacao/seletor-de-perfil";
import { Logo } from "@/components/marca/logo";
import type { Perfil } from "@/lib/conta";

/**
 * Sidebar fixa do desktop. No celular ela nao existe — la o mesmo conteudo
 * vira drawer (components/navegacao/menu-mobile.tsx).
 *
 * Sem sessao ela nao aparece: quem chega pela loja e cliente da barbearia, e
 * uma coluna de links que so levam a tela de login nao serve pra nada.
 */
export function Sidebar({
  logado,
  admin = false,
  barbeiroId,
  perfis,
}: {
  logado: boolean;
  admin?: boolean;
  /** Presente = barbeiro com conta própria (0052). */
  barbeiroId?: string;
  perfis: Perfil[];
}) {
  if (!logado) return null;

  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-y-auto border-r border-border bg-card lg:flex">
      <div className="border-b border-border p-4">
        <Link
          href="/agenda"
          aria-label="BARBOS — ir para a agenda"
          className="inline-flex rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Logo largura={132} />
        </Link>
      </div>

      <SeletorDePerfil perfis={perfis} atual={barbeiroId} className="px-3 pt-3" />
      <ListaRotas
        className="p-3"
        logado={logado}
        admin={admin}
        barbeiro={Boolean(barbeiroId)}
      />

      <LinksLegais className="mt-auto border-t border-border px-4 py-2" />
    </aside>
  );
}
