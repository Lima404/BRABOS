import Link from "next/link";

import { linkDoWhatsApp, dataCurta, mascararTelefone } from "@/lib/formato";
import { EMPRESA } from "@/lib/legal/empresa";
import { cn } from "@/lib/utils";

/** As peças dos documentos legais: título, índice, seção, lista e link. */

export type ItemDoIndice = { id: string; titulo: string };

const CLASSE_DO_LINK =
  "font-medium text-foreground underline underline-offset-4 decoration-primary decoration-2 hover:decoration-foreground";

export function Documento({
  titulo,
  versao,
  resumo,
  indice,
  children,
}: {
  titulo: string;
  versao: string;
  resumo: React.ReactNode;
  indice: readonly ItemDoIndice[];
  children: React.ReactNode;
}) {
  return (
    <article className="flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold tracking-tight">{titulo}</h1>
        <p className="text-sm text-muted-foreground">
          Versão de <time dateTime={versao}>{dataCurta(versao)}</time>
        </p>
        <div className="text-base">{resumo}</div>
      </header>

      <nav aria-label="Neste documento" className="rounded-xl border border-border bg-card p-4">
        <p className="px-2 text-sm font-semibold">Neste documento</p>
        <ol className="mt-1 grid sm:grid-cols-2">
          {indice.map((item, i) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-base text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span data-numero>{i + 1}.</span>
                {item.titulo}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {children}
    </article>
  );
}

/** O número e o título saem do índice, para os dois nunca divergirem. */
export function Secao({
  id,
  indice,
  children,
}: {
  id: string;
  indice: readonly ItemDoIndice[];
  children: React.ReactNode;
}) {
  const i = indice.findIndex((item) => item.id === id);
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="flex scroll-mt-24 flex-col gap-3">
      <h2 id={`${id}-titulo`} className="text-xl font-semibold tracking-tight">
        {i + 1}. {indice[i].titulo}
      </h2>
      {children}
    </section>
  );
}

export function Lista({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <ul className={cn("list-disc space-y-2 pl-6 marker:text-muted-foreground", className)}>
      {children}
    </ul>
  );
}

export function LinkDoTexto({ href, children }: { href: string; children: React.ReactNode }) {
  if (href.startsWith("mailto:")) {
    return (
      <a href={href} className={CLASSE_DO_LINK}>
        {children}
      </a>
    );
  }

  return href.startsWith("/") ? (
    <Link href={href} className={CLASSE_DO_LINK}>
      {children}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" className={CLASSE_DO_LINK}>
      {children}
    </a>
  );
}

/** Quem responde pelo BARBOS. O que ainda não foi informado não aparece. */
export function Responsavel() {
  const linhas = [
    ["Responsável", EMPRESA.responsavel],
    ["Documento", EMPRESA.documento],
    ["Endereço", EMPRESA.endereco],
  ].filter((l): l is [string, string] => l[1] !== null);
  const whatsapp = linkDoWhatsApp(EMPRESA.whatsapp, "Olá! Tenho uma dúvida sobre os documentos do BARBOS.");

  return (
    <dl className="grid gap-x-6 gap-y-2 rounded-xl border border-border bg-card p-4 sm:grid-cols-[auto_1fr]">
      <dt className="font-semibold">Sistema</dt>
      <dd>{EMPRESA.nome}, em www.barboss.com.br</dd>
      {linhas.map(([rotulo, valor]) => (
        <div key={rotulo} className="contents">
          <dt className="font-semibold">{rotulo}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
      {EMPRESA.email ? (
        <>
          <dt className="font-semibold">E-mail</dt>
          <dd className="break-words">
            <LinkDoTexto href={`mailto:${EMPRESA.email}`}>{EMPRESA.email}</LinkDoTexto>
          </dd>
        </>
      ) : null}
      <dt className="font-semibold">WhatsApp</dt>
      <dd>
        {whatsapp ? (
          <LinkDoTexto href={whatsapp}>{mascararTelefone(EMPRESA.whatsapp)}</LinkDoTexto>
        ) : (
          EMPRESA.whatsapp
        )}
      </dd>
    </dl>
  );
}
