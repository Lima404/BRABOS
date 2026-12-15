import { WHATSAPP_DO_BARBOS } from "@/lib/pagamento/planos";

/**
 * Quem responde pelo BARBOS, como aparece nos documentos legais.
 *
 * `null` = ainda não informado, e a linha não aparece. Nada aqui é
 * inventado: o responsável preenche os campos. A lei pede a identificação
 * (LGPD, art. 9º, III, e Decreto 7.962/2013, art. 2º), então eles precisam
 * ser preenchidos antes de divulgar os documentos.
 */
export const EMPRESA: {
  nome: string;
  /** Razão social do CNPJ, ou nome completo se for CPF. */
  responsavel: string | null;
  /** "CNPJ 00.000.000/0001-00" ou "CPF …". */
  documento: string | null;
  endereco: string | null;
  email: string | null;
  whatsapp: string;
} = {
  nome: "BARBOS",
  responsavel: "66.891.969 GABRIEL ANTONIO FERREIRA DE LIMA - ME",
  documento: "CNPJ 66.891.969/0001-08",
  endereco: null,
  email: "gabriel.lima2307@uol.com.br",
  whatsapp: WHATSAPP_DO_BARBOS,
};
