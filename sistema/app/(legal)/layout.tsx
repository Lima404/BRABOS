import Link from "next/link";

import { LinksLegais } from "@/components/legal/links-legais";
import { Logo } from "@/components/marca/logo";
import { TemaToggle } from "@/components/tema-toggle";

/**
 * Os documentos legais. Fora do grupo `(sistema)` de propósito: é leitura,
 * abre sem conta e não precisa de sessão nenhuma para ser montada.
 */
export default function LayoutLegal({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-20 border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-4 py-2 sm:py-3">
          <Link
            href="/"
            aria-label="BARBOS, ir para o sistema"
            className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Logo largura={116} />
          </Link>
          <TemaToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 text-base leading-7 sm:py-12">
        {children}
      </main>

      <footer className="border-t border-border">
        <LinksLegais className="mx-auto w-full max-w-3xl px-4 py-2" />
      </footer>
    </div>
  );
}
