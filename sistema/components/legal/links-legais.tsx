import Link from "next/link";

import { DOCUMENTOS } from "@/lib/legal/documentos";
import { cn } from "@/lib/utils";

/** Termos · Privacidade · Cookies, no rodapé de quem precisar. */
export function LinksLegais({ className }: { className?: string }) {
  return (
    <nav
      aria-label="Documentos legais"
      className={cn("flex flex-wrap gap-x-4 text-sm text-muted-foreground", className)}
    >
      {DOCUMENTOS.map((d) => (
        <Link
          key={d.href}
          href={d.href}
          className="inline-flex min-h-11 items-center rounded-lg underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span className="sr-only">{d.titulo}</span>
          <span aria-hidden="true">{d.curto}</span>
        </Link>
      ))}
    </nav>
  );
}
