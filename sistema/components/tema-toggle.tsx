"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { CHAVE_DO_TEMA } from "@/lib/cookies/categorias";
import { podeGuardar } from "@/lib/cookies/consentimento";

/**
 * Tema escuro nao e enfeite: e a barbearia as nove da noite com a tela no
 * balcao. Comeca em "system" e o barbeiro decide.
 *
 * Os dois icones sao renderizados e a classe `dark` decide qual aparece — sem
 * estado de "montado", sem efeito, e portanto sem divergencia de hidratacao.
 * O tema atual e lido so no clique, quando ja estamos no navegador.
 *
 * Sem a categoria "aparencia" aceita, o tema troca mas NAO fica gravado. O
 * `setTheme` do next-themes sempre grava; o evento de `storage` e o caminho
 * por onde ele recebe um tema sem gravar (e como uma aba segue a outra).
 */
export function TemaToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  function alternar() {
    const novo = resolvedTheme === "dark" ? "light" : "dark";
    if (podeGuardar("aparencia")) {
      setTheme(novo);
    } else {
      window.dispatchEvent(
        new StorageEvent("storage", { key: CHAVE_DO_TEMA, newValue: novo }),
      );
    }
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={alternar}
      aria-label="Alternar entre tema claro e escuro"
    >
      <Moon className="dark:hidden" />
      <Sun className="hidden dark:block" />
    </Button>
  );
}
