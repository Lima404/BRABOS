import { createHmac, timingSafeEqual } from "node:crypto";

import type { explicarErro } from "@/lib/whatsapp/meta";

/** O que o webhook da Meta manda, sem nada de rede: dá para testar no Node. */

/** Compara sem vazar pelo tempo de resposta quantos caracteres bateram. */
export function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A Meta assina o corpo CRU com a chave secreta do app. */
export function assinaturaConfere(corpo: string, assinatura: string, chave: string): boolean {
  const certa = `sha256=${createHmac("sha256", chave).update(corpo).digest("hex")}`;
  return iguais(certa, assinatura);
}

export type StatusDaMensagem = {
  mensagemId: string;
  situacao: "entregue" | "lida" | "falhou";
  erro: string | null;
};

const SITUACAO: Record<string, StatusDaMensagem["situacao"]> = {
  delivered: "entregue",
  read: "lida",
  failed: "falhou",
};

type Corpo = {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        statuses?: {
          id?: string;
          status?: string;
          errors?: { code?: number; title?: string; error_data?: { details?: string } }[];
        }[];
      };
    }[];
  }[];
};

/** Só os status que mudam algo. Mensagem recebida de alguém é ignorada. */
export function lerStatus(corpo: unknown, explicar: typeof explicarErro): StatusDaMensagem[] {
  const c = corpo as Corpo | null;
  if (c?.object !== "whatsapp_business_account" || !Array.isArray(c.entry)) return [];
  return c.entry
    .flatMap((e) => e.changes ?? [])
    .filter((m) => m.field === "messages")
    .flatMap((m) => m.value?.statuses ?? [])
    .flatMap((s) => {
      const situacao = SITUACAO[s.status ?? ""];
      if (!s.id || !situacao) return [];
      const e = s.errors?.[0];
      return [
        {
          mensagemId: s.id,
          situacao,
          erro:
            situacao === "falhou"
              ? explicar(e?.code, e?.error_data?.details ?? e?.title ?? "Não foi entregue.")
              : null,
        },
      ];
    });
}
