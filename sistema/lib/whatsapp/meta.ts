/**
 * A API oficial do WhatsApp (Cloud API, da Meta).
 *
 * Só no servidor. Sem `server-only` e sem import de valor porque os scripts
 * (`patch:publicar` e `whatsapp`) leem este mesmo arquivo direto no Node: os
 * modelos de mensagem moram num lugar só.
 *
 * Fora da janela de 24h aberta pelo cliente, o WhatsApp só entrega MODELO
 * aprovado pela Meta. Por isso aqui não existe "mandar texto livre".
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const VERSAO_DA_API = "v23.0";
const IDIOMA = "pt_BR";

export type ConfigWhatsApp = {
  token: string;
  numeroId: string;
  segredo: string;
  base: string;
};

type Ambiente = Record<string, string | undefined>;

export function baseDaApi(env: Ambiente): string {
  // Trocar o endereço existe para o teste com servidor de mentira. Só local:
  // o token vai no cabeçalho, e não pode sair para outro lugar.
  const outra = env.WHATSAPP_API_TESTE?.trim();
  if (outra && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(outra)) return outra;
  return `https://graph.facebook.com/${VERSAO_DA_API}`;
}

/** `null` = integração desligada. Falta de variável nunca derruba nada. */
export function configDoWhatsApp(env: Ambiente): ConfigWhatsApp | null {
  const token = env.WHATSAPP_TOKEN?.trim();
  const numeroId = env.WHATSAPP_NUMERO_ID?.trim();
  const segredo = env.WHATSAPP_SEGREDO?.trim();
  if (!token || !numeroId || !segredo) return null;
  return { token, numeroId, segredo, base: baseDaApi(env) };
}

// ---------- os modelos ----------
//
// Mudar texto aqui NÃO muda o que já foi aprovado: modelo novo pede nome novo
// (`_v2`) e `npm run whatsapp -- criar-modelos`. O corpo não pode começar nem
// terminar em variável.

const botao = (text: string, url: string) => ({
  type: "BUTTONS",
  buttons: [{ type: "URL", text, url }],
});

export const MODELO_AGENDAMENTO = "barbos_novo_agendamento";
export const MODELO_ATUALIZACAO = "barbos_atualizacao";

export const MODELOS = [
  {
    name: MODELO_AGENDAMENTO,
    language: IDIOMA,
    category: "UTILITY",
    components: [
      {
        type: "BODY",
        text: "Barbearia {{1}}: novo agendamento pelo link.\n\nCliente: {{2}}\nQuando: {{3}}\nServiço: {{4}}\n\nO horário já está na sua agenda.",
        example: {
          body_text: [
            ["NAVALHA", "PEDRO SILVA", "Quinta-feira, 7 de janeiro às 14:00", "CORTE com ANDRE LIMA"],
          ],
        },
      },
      botao("Abrir agenda", "https://www.barboss.com.br/agenda"),
    ],
  },
  {
    name: MODELO_ATUALIZACAO,
    language: IDIOMA,
    // Novidade de produto é marketing nas regras da Meta, e custa mais.
    category: "MARKETING",
    components: [
      {
        type: "BODY",
        text: "Olá, {{1}}! O BARBOS foi atualizado.\n\n*{{2}}*\n\n{{3}}\n\nVeja tudo o que mudou, com imagens, no botão abaixo.",
        example: {
          body_text: [
            [
              "NAVALHA",
              "Cada barbeiro com a própria conta",
              "Agora você convida o barbeiro pelo WhatsApp e ele entra com a senha dele.",
            ],
          ],
        },
      },
      botao("Ver novidades", "https://www.barboss.com.br/patch-notes"),
    ],
  },
];

/**
 * Valor de variável: a Meta recusa quebra de linha, tab e espaços seguidos.
 * Tira também a marcação do patch note, que no WhatsApp apareceria crua.
 */
export function limparVariavel(texto: string, max = 120): string {
  const limpo = texto
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!limpo) return "-";
  if (limpo.length <= max) return limpo;
  return `${limpo.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

// ---------- o envio ----------

export type RespostaDoEnvio = { ok: true; id: string } | { ok: false; erro: string };

/** O erro da Meta em português, com o que fazer. */
export function explicarErro(codigo: number | undefined, mensagem: string): string {
  const frase: Record<number, string> = {
    10: "O token não tem permissão para enviar.",
    190: "O token do WhatsApp venceu ou é inválido. Gere outro na Meta.",
    131026: "Esse número não recebe WhatsApp.",
    131030: "Número fora da lista de teste. Cadastre-o no painel da Meta.",
    131042: "Falta forma de pagamento na conta da Meta.",
    131049: "A Meta segurou a mensagem para não incomodar esse número.",
    131056: "Mensagens demais para o mesmo número. Espere um pouco.",
    132001: "O modelo de mensagem não existe ou ainda não foi aprovado.",
  };
  const conhecida = codigo === undefined ? undefined : frase[codigo];
  return `${conhecida ?? mensagem.slice(0, 200)}${codigo === undefined ? "" : ` (${codigo})`}`;
}

/** Nunca lança. `telefone` já vem com o país, só dígitos. */
export async function enviarModelo(
  config: ConfigWhatsApp,
  telefone: string,
  modelo: string,
  variaveis: string[],
  idioma = IDIOMA,
): Promise<RespostaDoEnvio> {
  try {
    const r = await fetch(`${config.base}/${config.numeroId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: telefone,
        type: "template",
        template: {
          name: modelo,
          language: { code: idioma },
          ...(variaveis.length > 0
            ? {
                components: [
                  {
                    type: "body",
                    parameters: variaveis.map((text) => ({ type: "text", text })),
                  },
                ],
              }
            : {}),
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const corpo = (await r.json().catch(() => null)) as {
      messages?: { id?: string }[];
      error?: { code?: number; message?: string };
    } | null;

    const id = corpo?.messages?.[0]?.id;
    if (r.ok && id) return { ok: true, id };
    return {
      ok: false,
      erro: explicarErro(corpo?.error?.code, corpo?.error?.message ?? `HTTP ${r.status}`),
    };
  } catch (erro) {
    // Tempo esgotado pode ter saído mesmo assim. Por isso ninguém reenvia
    // sozinho: melhor faltar um aviso do que repetir.
    return { ok: false, erro: `Sem resposta da Meta: ${(erro as Error).name}` };
  }
}

/** Envia e anota o resultado em `envios_whatsapp`. */
export async function enviarEAnotar(
  supabase: SupabaseClient,
  config: ConfigWhatsApp,
  envio: string,
  telefone: string,
  modelo: string,
  variaveis: string[],
): Promise<RespostaDoEnvio> {
  const r = await enviarModelo(config, telefone, modelo, variaveis);
  const { error } = await supabase.rpc("whatsapp_resultado", {
    p_segredo: config.segredo,
    p_envio: envio,
    p_mensagem_id: r.ok ? r.id : null,
    p_erro: r.ok ? null : r.erro,
  });
  if (error) console.error("[BARBOS] anotar envio do WhatsApp:", error.message);
  if (!r.ok) console.error("[BARBOS] WhatsApp não saiu:", r.erro);
  return r;
}

/**
 * Avisa toda barbearia que pediu. `supabase` tem que estar com sessão. O banco
 * só responde para versão recém-publicada, e uma vez só por barbearia.
 */
export async function avisarAtualizacao(
  supabase: SupabaseClient,
  config: ConfigWhatsApp,
  comunicadoId: string,
): Promise<{ enviadas: number; falhas: number }> {
  const { data, error } = await supabase.rpc("whatsapp_da_atualizacao", {
    p_segredo: config.segredo,
    p_comunicado: comunicadoId,
  });
  if (error) throw new Error(error.message);

  const aviso = data as {
    titulo: string;
    texto: string;
    destinos: { envio: string; telefone: string; barbearia: string }[];
  } | null;

  let enviadas = 0;
  const destinos = aviso?.destinos ?? [];
  // De dez em dez: rápido, sem chegar perto do limite por segundo da Meta.
  for (let i = 0; i < destinos.length; i += 10) {
    const lote = await Promise.all(
      destinos.slice(i, i + 10).map((d) =>
        enviarEAnotar(supabase, config, d.envio, d.telefone, MODELO_ATUALIZACAO, [
          limparVariavel(d.barbearia, 80),
          limparVariavel(aviso!.titulo),
          limparVariavel(aviso!.texto, 500),
        ]),
      ),
    );
    enviadas += lote.filter((r) => r.ok).length;
  }
  return { enviadas, falhas: destinos.length - enviadas };
}
