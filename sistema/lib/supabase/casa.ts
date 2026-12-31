import "server-only";

import type { criarClienteServidor } from "@/lib/supabase/servidor";

/**
 * O id da barbearia em que a sessão trabalha, para gravar linha nova. Para a
 * dona é o id da conta; para o barbeiro, o da casa dele (0052).
 *
 * Quem decide se pode gravar é o RLS. Aqui só se descobre onde.
 */
export async function casaDaSessao(
  supabase: Awaited<ReturnType<typeof criarClienteServidor>>,
  contaId: string,
): Promise<string> {
  const { data, error } = await supabase.rpc("barbearia_da_sessao");
  if (error && error.code !== "PGRST202") throw new Error(error.message);
  // Sem a 0052 só a dona entra, e a conta dela É a barbearia.
  return (data as string | null) ?? contaId;
}
