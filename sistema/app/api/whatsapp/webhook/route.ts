import { NextResponse } from "next/server";

import { clienteSemSessao } from "@/lib/pagamento/asaas";
import { explicarErro } from "@/lib/whatsapp/meta";
import { assinaturaConfere, iguais, lerStatus } from "@/lib/whatsapp/status";

/**
 * /api/whatsapp/webhook — a Meta conta se cada mensagem chegou (0055).
 *
 * Está em ROTAS_ABERTAS: quem chama é a Meta, sem sessão. O GET é a
 * conferência que ela faz ao cadastrar o endereço; o POST só vale assinado
 * com a chave secreta do app. Nunca registrar telefone nem texto no log.
 */
export function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const certo = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();
  if (
    !certo ||
    p.get("hub.mode") !== "subscribe" ||
    !iguais(certo, p.get("hub.verify_token") ?? "")
  ) {
    return new NextResponse("Não autorizado.", { status: 403 });
  }
  return new NextResponse(p.get("hub.challenge") ?? "", {
    headers: { "Content-Type": "text/plain" },
  });
}

export async function POST(request: Request) {
  const chave = process.env.WHATSAPP_APP_SECRET?.trim();
  const segredo = process.env.WHATSAPP_SEGREDO?.trim();
  const cru = await request.text();
  if (
    !chave ||
    !segredo ||
    !assinaturaConfere(cru, request.headers.get("x-hub-signature-256") ?? "", chave)
  ) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }

  let corpo: unknown;
  try {
    corpo = JSON.parse(cru);
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 });
  }

  const supabase = clienteSemSessao();
  for (const s of lerStatus(corpo, explicarErro)) {
    if (s.erro) console.error("[BARBOS] WhatsApp não entregue:", s.erro);

    const gravar = () =>
      supabase.rpc("whatsapp_status", {
        p_segredo: segredo,
        p_mensagem_id: s.mensagemId,
        p_situacao: s.situacao,
        p_erro: s.erro,
      });
    let r = await gravar();
    // O status pode chegar antes de o envio anotar o id da mensagem.
    if (!r.error && r.data === false) {
      await new Promise((ok) => setTimeout(ok, 2000));
      r = await gravar();
    }
    // Erro faz a Meta tentar de novo. Mensagem que não é nossa (teste pelo
    // painel ou pelo script) responde 200, senão ela insistiria por dias.
    if (r.error) {
      console.error("[BARBOS] status do WhatsApp não gravou:", r.error.message);
      return NextResponse.json({ erro: "Não gravou." }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true });
}
