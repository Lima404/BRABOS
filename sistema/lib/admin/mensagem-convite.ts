import { mesesPorExtenso, type ConviteDeBarbearia } from "@/lib/admin/tipos";

/**
 * O texto do convite, numa cópia só: o e-mail que o sistema manda e a
 * mensagem que o admin copia dizem a mesma coisa.
 */

export const ASSUNTO_DO_CONVITE = "Convite para o BARBOS";

export function linkDoConvite(id: string, origem: string): string {
  return `${origem}/cadastrar?pedido=${id}`;
}

type Dados = Pick<ConviteDeBarbearia, "id" | "email" | "nome" | "meses">;

function partes(c: Dados) {
  return {
    saudacao: c.nome ? `Olá, ${c.nome}!` : "Olá!",
    convite: `Você recebeu um convite para usar o BARBOS, com ${mesesPorExtenso(c.meses)} de acesso liberado.`,
    chamada: "Crie a conta da sua barbearia por este link:",
    regra: `O convite vale para o e-mail ${c.email}. O prazo começa a contar no dia em que a conta for criada.`,
  };
}

export function mensagemDoConvite(c: Dados, origem: string): string {
  const p = partes(c);
  return [
    p.saudacao,
    "",
    p.convite,
    "",
    p.chamada,
    linkDoConvite(c.id, origem),
    "",
    p.regra,
  ].join("\n");
}

function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * O mesmo convite em HTML de e-mail.
 *
 * As cores vão escritas, e aqui isso não é erro de revisão: leitor de
 * e-mail não entende variável de CSS. São os valores do tema claro do
 * `globals.css` — fundo, card, borda, texto, apoio e âmbar. Tabela e estilo
 * na própria tag pelo mesmo motivo: o Outlook e o Gmail descartam o resto.
 */
export function htmlDoConvite(c: Dados, origem: string): string {
  const p = partes(c);
  const link = escapar(linkDoConvite(c.id, origem));
  const fonte = "font-family:Inter,Arial,Helvetica,sans-serif";

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${ASSUNTO_DO_CONVITE}</title>
</head>
<body style="margin:0;padding:0;background:#f4f6f8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">
<tr><td align="center" style="padding-bottom:24px">
<img src="${escapar(origem)}/marca/logo.png" width="148" alt="BARBOS" style="display:block;border:0;width:148px;height:auto;${fonte};font-size:24px;font-weight:700;color:#14171c">
</td></tr>
<tr><td style="background:#ffffff;border:1px solid #c9cfd8;border-radius:12px;padding:28px 24px;${fonte};font-size:16px;line-height:24px;color:#14171c">
<p style="margin:0 0 16px;font-size:18px;font-weight:600">${escapar(p.saudacao)}</p>
<p style="margin:0 0 24px">${escapar(p.convite)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td align="center" style="background:#f0a93b;border-radius:8px">
<a href="${link}" style="display:block;padding:14px 20px;${fonte};font-size:16px;line-height:20px;font-weight:600;color:#14171c;text-decoration:none">Criar conta da barbearia</a>
</td></tr></table>
<p style="margin:24px 0 0;font-size:14px;line-height:21px;color:#5b6472">${escapar(p.regra)}</p>
<p style="margin:16px 0 0;font-size:14px;line-height:21px;color:#5b6472">Se o botão não abrir, copie este endereço no navegador:<br><a href="${link}" style="color:#8a5309;word-break:break-all">${link}</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
