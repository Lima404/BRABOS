import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarX, LinkIcon } from "lucide-react";

import { AgendarPublico } from "@/components/agendamento-online/agendar-publico";
import { Alerta } from "@/components/ui/alerta";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { ehDaCasa, obterSessao } from "@/lib/conta";
import { obterAgendaPublica } from "@/lib/agendamento-online/repositorio";
import { horarioInicialPublico } from "@/lib/agendamento-online/tipos";
import { agoraNaBarbearia, hojeNaBarbearia } from "@/lib/formato";

type Props = PageProps<"/agendar/[barbearia]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { barbearia } = await params;
  const leitura = await obterAgendaPublica(barbearia, hojeNaBarbearia());

  // O título é o que aparece na aba e no link colado no WhatsApp —
  // "Agendar | BARBOS" não diz de quem é.
  return leitura.ok
    ? {
        title: `Agendar na ${leitura.agenda.barbearia.nome}`,
        description: `Escolha o horário na ${leitura.agenda.barbearia.nome}.`,
      }
    : { title: "Agendamento indisponível" };
}

/**
 * A tela pública de agendamento. **Abre sem sessão** — é o destino do link
 * que a barbearia manda no WhatsApp.
 *
 * Quem diz de qual barbearia é a agenda é o apelido na URL, não o cookie: o
 * cliente que recebeu o link não tem conta nenhuma.
 *
 * Três saídas, e não duas: apelido errado é 404 de verdade; banco sem
 * resposta é uma tela que EXPLICA. Antes as duas caíam no mesmo 404 mudo, e
 * uma migração pendente virava "This page could not be found" — o erro morria
 * no log do servidor, que é exatamente o que o AGENTS.md manda não fazer.
 */
export default async function AgendarPage({ params }: Props) {
  const { barbearia: slug } = await params;

  const hoje = hojeNaBarbearia();

  const [leitura, sessao] = await Promise.all([
    obterAgendaPublica(slug, hoje),
    obterSessao(),
  ]);

  if (!leitura.ok && leitura.motivo === "nao-encontrada") notFound();

  // Convite que não vale mais NÃO é 404, e não é pane: o endereço está certo,
  // a barbearia existe, e o que acabou foi o prazo ou as vagas. Quem recebeu
  // o link precisa saber disso para pedir outro — mandado para um 404, ficaria
  // tentando o mesmo endereço achando que digitou errado.
  //
  // Não oferecemos aqui o link fixo da barbearia como saída, por mais tentador
  // que seja: um convite de cinco vagas que termina entregando a porta aberta
  // não é um convite de cinco vagas.
  if (!leitura.ok && leitura.motivo === "convite-invalido") {
    const titulo =
      leitura.estado === "expirado"
        ? "Esse link expirou"
        : leitura.estado === "esgotado"
          ? "Esse link já foi todo usado"
          : "Esse link foi desativado";

    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4 py-6">
        <EstadoVazio icone={LinkIcon} titulo={titulo} descricao={leitura.erro} />
        <Alerta tom="info" titulo="Como marcar mesmo assim">
          Fale com a barbearia pelo WhatsApp e peça o link novo — ou marque
          direto com ela.
        </Alerta>
      </div>
    );
  }

  if (!leitura.ok) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4 py-6">
        <EstadoVazio
          icone={CalendarX}
          titulo="Agendamento fora do ar"
          descricao="Não consegui carregar os horários desta barbearia agora. Tente de novo em alguns minutos, ou fale com ela direto."
        />

        {/* O detalhe técnico só para quem tem conta — é dono de barbearia, e
            é quem pode resolver. O cliente não tem o que fazer com isso. */}
        {sessao.logado && !sessao.barbeiro ? (
          <Alerta tom="aviso" titulo="Detalhe para você, dono">
            {leitura.detalhe}
          </Alerta>
        ) : null}
      </div>
    );
  }

  const agenda = leitura.agenda;
  const daCasa = ehDaCasa(sessao, agenda.barbearia.id);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
          Agendamento online
        </p>
        <h1 className="text-2xl font-bold tracking-tight">
          {agenda.barbearia.nome}
        </h1>
        <p className="text-muted-foreground">
          Escolha o serviço, o barbeiro e o horário. Não precisa criar conta.
        </p>
      </header>

      {daCasa ? (
        <Alerta tom="info" titulo="Você está vendo a tela do cliente">
          É assim que o cliente enxerga o link. A faixa da direita mostra os
          horários ocupados <strong>sem nome nenhum</strong> — quem recebe o
          link vê que as 10h estão presas, mas não de quem.
        </Alerta>
      ) : null}

      <AgendarPublico
        inicial={agenda}
        slug={slug}
        horarioInicial={horarioInicialPublico(agenda, hoje, agoraNaBarbearia())}
      />
    </div>
  );
}
