"use server";

import type { AcessosDaEquipe, ConviteDeBarbeiro } from "@/lib/barbearia/tipos";
import type { Consulta } from "@/lib/consulta";
import { criarClienteServidor } from "@/lib/supabase/servidor";

/**
 * Convite de barbeiro (0052). Quem decide se a sessão pode convidar é o
 * banco. O código do convite NUNCA vai para o log.
 */

function falhou(
  operacao: string,
  erro: { code?: string; message: string },
): { ok: false; erro: string } {
  console.error(`[BARBOS] ${operacao}:`, erro.code ?? "", erro.message);
  if (erro.code === "PGRST202") {
    return {
      ok: false,
      erro: "O convite de barbeiro ainda não está ligado no banco. Rode a migração 0052.",
    };
  }
  if (erro.code === "42501") {
    return { ok: false, erro: "Só a conta da barbearia gerencia convites." };
  }
  return { ok: false, erro: "Não consegui falar com o servidor. Tente de novo." };
}

export async function listarAcessos(): Promise<Consulta<AcessosDaEquipe>> {
  try {
    const supabase = await criarClienteServidor();
    const [acessos, convites] = await Promise.all([
      supabase.rpc("acessos_da_equipe"),
      supabase.rpc("convites_da_equipe"),
    ]);
    if (acessos.error) return falhou("listar acessos", acessos.error);
    if (convites.error) return falhou("listar convites", convites.error);
    return {
      ok: true,
      dados: {
        emails: Object.fromEntries(
          (acessos.data as { barbeiro_id: string; email: string }[]).map((a) => [
            a.barbeiro_id,
            a.email,
          ]),
        ),
        convites: convites.data as ConviteDeBarbeiro[],
      },
    };
  } catch (erro) {
    return falhou("listar acessos", erro as Error);
  }
}

export type RespostaDoConvite =
  | { ok: true; jaExistia: boolean; convite: ConviteDeBarbeiro }
  | { ok: false; erro: string };

/** Com convite pendente igual, devolve O MESMO: não troca link nem prazo. */
export async function gerarConvite(
  email: string,
  barbeiroId: string | null,
): Promise<RespostaDoConvite> {
  try {
    const supabase = await criarClienteServidor();
    const { data, error } = await supabase.rpc("convidar_barbeiro", {
      p_email: email,
      p_barbeiro: barbeiroId,
    });
    if (error) return falhou("gerar convite", error);
    return data as RespostaDoConvite;
  } catch (erro) {
    return falhou("gerar convite", erro as Error);
  }
}

export async function cancelarConviteDeBarbeiro(
  id: string,
): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    const supabase = await criarClienteServidor();
    const { data, error } = await supabase.rpc("cancelar_convite_barbeiro", { p_id: id });
    if (error) return falhou("cancelar convite", error);
    return data
      ? { ok: true }
      : { ok: false, erro: "Esse convite já foi aceito ou cancelado. Atualize a página." };
  } catch (erro) {
    return falhou("cancelar convite", erro as Error);
  }
}
