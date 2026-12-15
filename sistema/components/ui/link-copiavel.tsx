"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Um endereço público para a dona copiar e mandar.
 *
 * O domínio vem de `window.location.origin`, nunca escrito à mão: em
 * desenvolvimento é `localhost`, na Vercel é o domínio de lá, e um valor fixo
 * no código vira link quebrado no dia em que o domínio mudar — ou, pior, um
 * QR code impresso apontando pro lugar errado.
 *
 * A origem é lida com `useSyncExternalStore`, e não direto no render: no
 * servidor não existe `window`, então a versão do servidor (`""`) faz o
 * primeiro render mostrar só o caminho, nas duas pontas igual. Montar a URL
 * completa já no render seria texto diferente entre servidor e cliente — o
 * erro de hidratação que a agenda já teve uma vez.
 */
export function LinkCopiavel({
  caminho,
  rotulo = "Copiar link",
  compacto = false,
}: {
  /** Começa com "/" — o domínio entra sozinho. */
  caminho: string;
  rotulo?: string;
  /**
   * Botão só com o ícone, numa linha só.
   *
   * Para lista: numa coluna estreita, o rótulo escrito empurra o endereço
   * para a linha de baixo e cada item passa a ter uma altura diferente. O
   * `aria-label` mantém o botão anunciado por extenso.
   */
  compacto?: boolean;
}) {
  const origem = useSyncExternalStore(
    nadaMuda,
    () => window.location.origin,
    () => "",
  );
  const [copiado, setCopiado] = useState(false);

  const enderecoCompleto = `${origem}${caminho}`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(enderecoCompleto);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch (erro) {
      // Área de transferência bloqueada (http fora de localhost, permissão
      // negada). O endereço continua na tela para copiar na mão.
      console.error("[BARBOS] não consegui copiar o endereço:", erro);
    }
  }

  return (
    <div
      className={
        compacto
          ? "flex items-center gap-2"
          : "flex flex-col gap-2 sm:flex-row sm:items-center"
      }
    >
      <code className="min-w-0 flex-1 truncate rounded-lg bg-secondary px-3 py-2.5 font-mono text-sm">
        {enderecoCompleto || caminho}
      </code>

      <Button
        type="button"
        variant="outline"
        size={compacto ? "icon" : "default"}
        onClick={copiar}
        aria-label={compacto ? (copiado ? "Copiado" : rotulo) : undefined}
        className="shrink-0"
      >
        {copiado ? <Check /> : <Copy />}
        {compacto ? null : copiado ? "Copiado" : rotulo}
      </Button>

      {/* aria-live: quem usa leitor de tela ouve a confirmação, que de outro
          jeito só existiria como troca de ícone. */}
      <span aria-live="polite" className="sr-only">
        {copiado ? "Endereço copiado." : ""}
      </span>
    </div>
  );
}

/** A origem da página não muda sem recarregar: não há o que assinar. */
function nadaMuda() {
  return () => {};
}
