/**
 * Membro da equipe — linha em `barbeiros`. Pode ou não ter conta própria
 * (0052), e o `id` é o mesmo antes e depois de ganhar uma.
 */
export type Barbeiro = {
  id: string;
  nome: string;
  telefone: string;
  /** Caminho no bucket `barbeiros`. */
  foto?: string | null;
};

/** O usuário do Instagram, sem o @. O mesmo formato do CHECK da 0052. */
export const INSTAGRAM = /^[a-z0-9._]{1,30}$/;

/** Aceita "@Joao", "joao" ou o link do perfil. */
export function limparInstagram(texto: string): string {
  return texto
    .trim()
    .toLowerCase()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//, "")
    .replace(/^@/, "")
    .replace(/[/?].*$/, "");
}

/** Um convite de barbeiro que ainda pede alguma ação (0052). */
export type ConviteDeBarbeiro = {
  id: string;
  email: string;
  /** Null = profissional novo, criado só quando ele aceitar. */
  barbeiroId: string | null;
  nome: string | null;
  situacao: "pendente" | "expirado" | "cancelado";
  /** A chave do link. Só vem enquanto ele vale. */
  codigo: string | null;
  expiraEm: string;
  criadoEm: string;
};

export type AcessosDaEquipe = {
  /** Barbeiro → e-mail da conta dele. */
  emails: Record<string, string>;
  convites: ConviteDeBarbeiro[];
};
