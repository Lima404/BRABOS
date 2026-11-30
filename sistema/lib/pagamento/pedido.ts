import "server-only";

import { clienteSemSessao } from "@/lib/pagamento/asaas";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * O que o pedido do endereço permite fazer no cadastro.
 *
 *   pode        pago e ainda sem conta: o formulário abre
 *   aguardando  o checkout existe, o Asaas ainda não confirmou
 *   usado       pago, mas já virou uma conta
 *   recusado    cancelado, expirado ou estornado
 *   ausente     sem pedido, ou um id que não existe
 *   erro        não deu para perguntar ao banco
 */
export type PedidoNoCadastro = "pode" | "aguardando" | "usado" | "recusado" | "ausente" | "erro";

/** O convite do Painel Admin (0048) por trás do pedido, se for um. */
export type ConviteNoCadastro = {
  email: string;
  nome: string | null;
  meses: number;
  /** Já abriu uma conta — mesmo que ela tenha sido apagada depois. */
  usado: boolean;
};

/**
 * `null` = pedido comum (pago no Asaas, ou convite do SQL Editor).
 * `"erro"` = não deu para perguntar. Sem a 0048 no banco a função não
 * existe, e aí não há convite nenhum: é `null`, não erro.
 */
export async function conviteDoCadastro(
  pedido: unknown,
): Promise<ConviteNoCadastro | null | "erro"> {
  if (typeof pedido !== "string" || !UUID.test(pedido)) return null;

  const { data, error } = await clienteSemSessao()
    .rpc("convite_do_cadastro", { p_id: pedido })
    .maybeSingle<ConviteNoCadastro>();

  if (error) {
    if (error.code === "PGRST202") return null;
    console.error("[BARBOS] falha ao ler o convite:", error.message);
    return "erro";
  }
  return data;
}

export async function pedidoParaCadastro(pedido: unknown): Promise<PedidoNoCadastro> {
  if (typeof pedido !== "string" || !UUID.test(pedido)) return "ausente";

  const { data, error } = await clienteSemSessao()
    .rpc("situacao_do_pedido", { p_id: pedido })
    .maybeSingle<{ situacao: string; plano: string; livre: boolean }>();

  if (error) {
    console.error("[BARBOS] falha ao ler o pedido:", error.message);
    return "erro";
  }
  if (!data) return "ausente";
  if (data.situacao === "aguardando") return "aguardando";
  if (data.situacao !== "pago") return "recusado";
  return data.livre ? "pode" : "usado";
}
