import "server-only";

/**
 * Mandar e-mail pelo Resend, só do lado do servidor.
 *
 *   RESEND_API_KEY   a chave, de preferência com permissão só de envio.
 *                    NUNCA com `NEXT_PUBLIC_`: com ela qualquer um manda
 *                    e-mail em nome do BARBOS.
 *   EMAIL_REMETENTE  opcional. O domínio precisa estar verificado no
 *                    Resend; sem ela, vale o remetente abaixo.
 *
 * Sem a chave nada quebra: a tela esconde o envio e fica só a mensagem
 * pronta para mandar à mão. É o estado escolhido em 30/11/2026.
 */

const REMETENTE_PADRAO = "BARBOS <convite@barboss.com.br>";

/** Esperar mais que isto prende o admin olhando para um botão parado. */
const LIMITE_MS = 10_000;

export type Envio = { ok: true } | { ok: false; erro: string };

/** Diz o que houve em português. O original já foi para o log. */
function motivo(status: number, nome: string, mensagem: string): string {
  if (status === 429) {
    return /quota/i.test(nome)
      ? "O limite de e-mails do plano acabou."
      : "Muitos e-mails no mesmo segundo. Tente de novo.";
  }
  if (/not verified|testing emails/i.test(mensagem)) {
    return "O domínio de envio ainda não foi verificado no Resend.";
  }
  if (status === 401 || status === 403) {
    return "O Resend recusou a chave de envio.";
  }
  if (status === 400 || status === 422) {
    return "O Resend recusou este endereço de e-mail.";
  }
  return "O serviço de e-mail não respondeu. Tente de novo em instantes.";
}

/** Há chave? Sem ela a tela nem oferece o envio. Lida a cada requisição. */
export function envioLigado(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export async function enviarEmail(entrada: {
  para: string;
  assunto: string;
  texto: string;
  html: string;
  /** Repetir o MESMO envio em até 24h não manda outro e-mail. */
  chaveUnica: string;
}): Promise<Envio> {
  const chave = process.env.RESEND_API_KEY?.trim();
  if (!chave) {
    return { ok: false, erro: "O envio automático ainda não está ligado." };
  }

  try {
    const resposta = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${chave}`,
        "Content-Type": "application/json",
        "User-Agent": "BARBOS-sistema/1.0",
        "Idempotency-Key": entrada.chaveUnica,
      },
      body: JSON.stringify({
        from: process.env.EMAIL_REMETENTE?.trim() || REMETENTE_PADRAO,
        to: [entrada.para],
        subject: entrada.assunto,
        text: entrada.texto,
        html: entrada.html,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(LIMITE_MS),
    });
    if (resposta.ok) return { ok: true };

    const dados = (await resposta.json().catch(() => ({}))) as {
      name?: unknown;
      message?: unknown;
    };
    const nome = String(dados.name ?? "");
    const mensagem = String(dados.message ?? "");
    console.error(`[BARBOS] Resend recusou (HTTP ${resposta.status}) ${nome}: ${mensagem}`);
    return { ok: false, erro: motivo(resposta.status, nome, mensagem) };
  } catch (erro) {
    console.error("[BARBOS] falha ao falar com o Resend:", erro);
    // Sem resposta não dá para saber se saiu: a chave única é o que torna
    // seguro tentar de novo.
    return { ok: false, erro: motivo(0, "", "") };
  }
}
