/**
 * Barbeiro escolhido na agenda — sobrevive a F5 e a sair da página.
 *
 * Só grava com a categoria "agenda" aceita no aviso de cookies.
 *
 * Uma conta = uma barbearia neste login. Se o id salvo não existir mais na
 * equipe (barbeiro removido), a agenda cai no primeiro da lista.
 */

export const CHAVE_DO_BARBEIRO = "barbos.agenda.barbeiroId";

export function lerBarbeiroSalvo(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(CHAVE_DO_BARBEIRO);
  } catch {
    return null;
  }
}

export function salvarBarbeiroEscolhido(id: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CHAVE_DO_BARBEIRO, id);
  } catch {
    // Storage cheio ou bloqueado — a sessão continua sem persistir.
  }
}
