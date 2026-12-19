/**
 * Os documentos legais e a VERSÃO que a barbearia aceita no cadastro.
 *
 * A versão é a data do texto. Mudou o conteúdo de um documento, mude a data
 * dele no mesmo commit: é ela que fica gravada em `aceites` (0050), e é
 * assim que dá para saber qual texto cada barbearia leu. O texto antigo
 * continua no git.
 */
export const VERSAO_TERMOS = "2026-11-30";
export const VERSAO_PRIVACIDADE = "2026-11-30";
export const VERSAO_COOKIES = "2026-12-19";

/**
 * O que a caixa do cadastro envia. O servidor compara com o que está valendo
 * na hora: quem abriu a página antes de o texto mudar aceitou OUTRO texto.
 */
export const VERSAO_DO_ACEITE = `${VERSAO_TERMOS}|${VERSAO_PRIVACIDADE}`;

export const DOCUMENTOS = [
  { href: "/termos", titulo: "Termos de Uso", curto: "Termos" },
  { href: "/privacidade", titulo: "Política de Privacidade", curto: "Privacidade" },
  { href: "/cookies", titulo: "Política de Cookies", curto: "Cookies" },
] as const;
