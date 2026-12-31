import type { ConviteDeBarbeiro } from "@/lib/barbearia/tipos";
import { momentoPorExtenso } from "@/lib/formato";

/**
 * O link do convite. O código vai DEPOIS do `#`, e isso é proteção: o
 * navegador não manda essa parte ao servidor, então ela não aparece em log
 * de acesso, nem na prévia que o WhatsApp monta, nem no endereço de origem
 * que um site de fora recebe.
 */
export function linkDoConviteDeBarbeiro(codigo: string, origem: string): string {
  return `${origem}/convite#${codigo}`;
}

/** O texto que a barbearia cola no WhatsApp. `null` sem link que valha. */
export function mensagemDoConviteDeBarbeiro(
  c: Pick<ConviteDeBarbeiro, "codigo" | "nome" | "email" | "expiraEm">,
  barbearia: string,
  origem: string,
): string | null {
  if (!c.codigo) return null;
  return `${c.nome ? `Olá, ${c.nome}! 💈` : "Olá! 💈"}

A *${barbearia}* convidou você para fazer parte da equipe na *Barbos*!

Por lá, você poderá acompanhar seus agendamentos, organizar seus horários e configurar suas folgas.

🔗 *Acesse seu convite*
${linkDoConviteDeBarbeiro(c.codigo, origem)}

📧 *Seu e-mail de acesso*
${c.email}

Se for seu primeiro acesso, abra o link, crie uma senha e confirme-a. Se você já tem uma conta na Barbos com esse e-mail, entre com sua senha habitual para aceitar o convite.

O link é pessoal e válido até ${momentoPorExtenso(c.expiraEm)}. Não o encaminhe a outras pessoas.

Seja bem-vindo à equipe! 🤝`;
}
