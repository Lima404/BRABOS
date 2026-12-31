import "server-only";

import { diaComSemana } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import {
  avisarAtualizacao,
  configDoWhatsApp,
  enviarEAnotar,
  limparVariavel,
  MODELO_AGENDAMENTO,
  type RespostaDoEnvio,
} from "@/lib/whatsapp/meta";

/**
 * Os avisos no WhatsApp da barbearia (0054).
 *
 * Como no push: quando isto roda, o horário (ou o patch note) JÁ está
 * gravado. Nada aqui pode virar erro na tela de quem marcou ou publicou.
 */

export const whatsappLigado = () => configDoWhatsApp(process.env) !== null;

/** Chamado dentro de `after()`, sem sessão. */
export async function avisarAgendamentoNoWhatsApp(agendamentoId: string): Promise<void> {
  const config = configDoWhatsApp(process.env);
  if (!config) return;

  try {
    const supabase = await criarClienteServidor();
    const { data, error } = await supabase.rpc("whatsapp_do_agendamento", {
      p_segredo: config.segredo,
      p_agendamento: agendamentoId,
    });
    if (error) {
      console.error("[BARBOS] aviso no WhatsApp:", error.code ?? "", error.message);
      return;
    }
    const a = data as {
      envio: string;
      telefone: string;
      barbearia: string;
      cliente: string;
      data: string;
      horario: string;
      servico: string;
      barbeiro: string;
    } | null;
    if (!a) return;

    // O telefone do cliente fica de fora de propósito: está na agenda, a um
    // toque, e não precisa passar pela Meta.
    await enviarEAnotar(supabase, config, a.envio, a.telefone, MODELO_AGENDAMENTO, [
      limparVariavel(a.barbearia, 80),
      limparVariavel(a.cliente),
      `${diaComSemana(a.data)} às ${a.horario}`,
      limparVariavel(a.barbeiro ? `${a.servico} com ${a.barbeiro}` : a.servico),
    ]);
  } catch (erro) {
    console.error("[BARBOS] o aviso no WhatsApp lançou exceção:", erro);
  }
}

/** Chamado dentro de `after()`, com a sessão da conta admin. */
export async function avisarAtualizacaoNoWhatsApp(comunicadoId: string): Promise<void> {
  const config = configDoWhatsApp(process.env);
  if (!config) return;
  try {
    await avisarAtualizacao(await criarClienteServidor(), config, comunicadoId);
  } catch (erro) {
    console.error("[BARBOS] aviso de atualização no WhatsApp:", erro);
  }
}

/** A mensagem de agendamento com dados de exemplo, para o número salvo. */
export async function enviarTesteNoWhatsApp(): Promise<RespostaDoEnvio> {
  const config = configDoWhatsApp(process.env);
  if (!config) return { ok: false, erro: "O WhatsApp ainda não está ligado no BARBOS." };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("whatsapp_teste", { p_segredo: config.segredo });
  if (error) {
    console.error("[BARBOS] teste do WhatsApp:", error.code ?? "", error.message);
    return { ok: false, erro: "Não consegui mandar o teste. Tente de novo." };
  }
  const t = data as { envio?: string; telefone?: string; barbearia?: string; motivo?: string };
  if (t.motivo === "sem-numero") return { ok: false, erro: "Salve o número primeiro." };
  if (t.motivo === "limite") {
    return { ok: false, erro: "Espere um minuto entre os testes. São 5 por dia, no máximo." };
  }
  return enviarEAnotar(supabase, config, t.envio!, t.telefone!, MODELO_AGENDAMENTO, [
    limparVariavel(t.barbearia ?? "", 80),
    "CLIENTE DE TESTE",
    "Mensagem de teste, nenhum horário foi marcado",
    "TESTE",
  ]);
}
