import type { Metadata } from "next";

import { AceitarConvite } from "@/app/convite/aceitar-convite";
import { LinksLegais } from "@/components/legal/links-legais";
import { Logo } from "@/components/marca/logo";

// Genérico de propósito: é o que aparece na prévia do WhatsApp, e quem monta
// a prévia não recebe o código (ele vai depois do #).
export const metadata: Metadata = {
  title: "Convite para a equipe",
  description: "Aceite o convite da barbearia para acessar a sua agenda.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ConvitePage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo largura={168} />
        </div>
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <AceitarConvite />
        </div>
        <LinksLegais className="mt-6 justify-center" />
      </div>
    </main>
  );
}
