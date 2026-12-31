"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarCheck,
  CalendarPlus,
  CalendarX,
  Loader2,
  MessageCircle,
} from "lucide-react";

import {
  agendarPeloLink,
  buscarClientePublico,
  buscarDiaPublico,
} from "@/app/(sistema)/agendar/acoes";
import {
  FormularioAgendamento,
  ID_FORMULARIO_AGENDAMENTO,
} from "@/components/agenda/formulario-agendamento";
import { LinhaDoTempoDia } from "@/components/agenda/linha-do-tempo-dia";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { conflitoCom } from "@/lib/agenda/conflitos";
import { configuracaoDoBarbeiro } from "@/lib/agenda/barbeiro";
import { atendeNoDiaDaSemana, proximoHorarioLivre } from "@/lib/agenda/horarios";
import type { DadosAgendamento } from "@/app/(sistema)/agenda/acoes";
import {
  ocupadoComoAgendamento,
  recadoDoAgendamento,
  type AgendaPublica,
} from "@/lib/agendamento-online/tipos";
import { temNomeESobrenome } from "@/lib/clientes/tipos";
import { chaves } from "@/lib/query";
import {
  agoraNaBarbearia,
  diaComSemana,
  digitosDoTelefone,
  ehHoje,
  hojeNaBarbearia,
} from "@/lib/formato";

/**
 * A tela que o cliente abre pelo link — sem conta, sem senha.
 *
 * Usa o MESMO `FormularioAgendamento` e a MESMA `LinhaDoTempoDia` do modal
 * interno. Duplicar os dois aqui significaria manter duas checagens de
 * conflito e dois desenhos de faixa horária, que divergem no primeiro ajuste.
 *
 * A diferença está nos dados, não na tela: a faixa mostra blocos escritos
 * "Ocupado", porque a RPC pública não devolve nome de cliente nenhum.
 */
export function AgendarPublico({
  inicial,
  slug,
  horarioInicial,
}: {
  inicial: AgendaPublica;
  slug: string;
  /**
   * Próximo horário livre, calculado no servidor (`horarioInicialPublico`).
   * Vem pronto de lá porque depende do relógio: calcular aqui faria o HTML
   * do servidor discordar da hidratação.
   */
  horarioInicial: string;
}) {
  const clienteQuery = useQueryClient();
  const [data, setData] = useState(() => hojeNaBarbearia());
  const [clienteNome, setClienteNome] = useState("");
  const [clienteTelefone, setClienteTelefone] = useState("");
  /**
   * Vazio: quem marca escolhe o barbeiro, e o campo abre em "Selecione um
   * barbeiro".
   *
   * Nascia no primeiro da lista, e isso marcava com alguém que o cliente
   * não escolheu — para ele os nomes ainda não significam nada, então o
   * primeiro da lista é só o primeiro da lista.
   */
  const [barbeiroId, setBarbeiroId] = useState("");
  const [servicoId, setServicoId] = useState("");
  const [horario, setHorario] = useState(horarioInicial);
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, setPendente] = useState(false);
  const [pronto, setPronto] = useState<{ data: string; horario: string } | null>(
    null,
  );
  /**
   * Remonta o formulário em "Marcar outro horário". Ele guarda por dentro
   * a resposta da busca do telefone; sem remontar, a tela voltaria limpa
   * por fora e ainda dizendo "você já marcou aqui" por dentro.
   */
  const [rodada, setRodada] = useState(0);

  // O dia muda quando o cliente troca a data; o resto (serviços, equipe,
  // expediente) não muda, então o `inicial` cobre enquanto a busca não volta.
  //
  // `staleTime` 30s e não 0. Com 0, o `initialData` nascia VELHO: a tela
  // pedia o dia de novo no primeiro render, repetindo a consulta que o
  // servidor acabara de fazer para montar a própria página. Trocar de
  // data continua buscando (é outra chave, sem dado nenhum), e o que
  // precisa chegar na hora — o horário que acabou de ser marcado —
  // continua chegando, porque a confirmação invalida a chave, e
  // invalidação não espera `staleTime`.
  const { data: dia, isFetching } = useQuery({
    queryKey: chaves.agendarPublico.dia(slug, data),
    queryFn: () => buscarDiaPublico(slug, data),
    initialData: data === hojeNaBarbearia() ? inicial : undefined,
    staleTime: 30 * 1000,
  });

  const agenda = dia ?? inicial;

  // Enquanto a busca do novo dia não volta, `agenda` ainda é o dia anterior —
  // e o `folga` dele também. Dizer "fechado" sobre a data errada é pior que
  // não dizer nada, então o aviso espera a resposta chegar.
  const ehFolga = agenda.folga && !isFetching;

  // O dia da semana não espera busca nenhuma: a configuração já está aqui.
  const fechado =
    ehFolga || !atendeNoDiaDaSemana(data, agenda.configuracao);

  // O expediente de quem foi escolhido (0052). Sem escolha, o da casa.
  const configuracao = useMemo(
    () =>
      configuracaoDoBarbeiro(
        agenda.configuracao,
        agenda.barbeiros.find((b) => b.id === barbeiroId)?.horario,
      ),
    [agenda.configuracao, agenda.barbeiros, barbeiroId],
  );
  const barbeiroNaoAtende = !fechado && !atendeNoDiaDaSemana(data, configuracao);

  const servico = useMemo(
    () => agenda.servicos.find((s) => s.id === servicoId),
    [agenda.servicos, servicoId],
  );

  // Só os horários DESTE barbeiro viram bloco: o dia do colega não impede
  // ninguém, e mostrar tudo faria a faixa parecer lotada sem estar.
  const ocupados = useMemo(
    () =>
      agenda.ocupados
        .filter((o) => o.barbeiroId === barbeiroId)
        .map((o, i) => ocupadoComoAgendamento(o, data, i)),
    [agenda.ocupados, barbeiroId, data],
  );

  async function enviar(dados: DadosAgendamento) {
    setErro(null);

    // O telefone primeiro, na mesma ordem dos campos.
    if (digitosDoTelefone(dados.clienteTelefone).length < 10) {
      setErro("Informe seu telefone com DDD — é por ele que a barbearia fala com você.");
      return;
    }
    // Nome vazio só vale para quem já tem cadastro e marca para si. Quem
    // digita — cliente novo, ou para outra pessoa — escreve nome e
    // sobrenome (pedido do Gabriel, 10/11/2026).
    const nomeVazio = dados.clienteNome.trim().length === 0;
    if (nomeVazio ? !dados.clienteCadastrado : !temNomeESobrenome(dados.clienteNome)) {
      setErro("Informe nome e sobrenome.");
      return;
    }
    if (!dados.barbeiroId) {
      setErro("Selecione um barbeiro.");
      return;
    }
    if (!dados.servicoId) {
      setErro("Escolha o serviço.");
      return;
    }
    if (fechado) {
      setErro("A barbearia não abre nesse dia. Escolha outra data.");
      return;
    }
    if (barbeiroNaoAtende) {
      setErro("Esse barbeiro não atende nesse dia. Escolha outra data, ou outro barbeiro.");
      return;
    }

    // Aviso antes de ir ao servidor. A barreira de verdade continua sendo a
    // trava do banco — entre desenhar a faixa e tocar em confirmar, alguém
    // pode ter pegado o mesmo horário.
    const choque = conflitoCom(
      {
        data: dados.data,
        horario: dados.horario,
        duracaoMin: servico?.duracaoMin ?? 30,
      },
      ocupados,
    );

    if (choque) {
      setErro("Esse horário já está ocupado. Escolha outro na faixa ao lado.");
      return;
    }

    // O cliente pode ter deixado a página aberta a tarde inteira. O servidor
    // recusa de novo (migração 0032) — aqui é só para ele não levar a recusa
    // depois de preencher o nome.
    if (ehHoje(dados.data) && dados.horario < agoraNaBarbearia()) {
      setErro(
        `Esse horário já passou — agora são ${agoraNaBarbearia()}. Escolha um mais tarde, ou outro dia.`,
      );
      return;
    }

    setPendente(true);
    try {
      const resultado = await agendarPeloLink({
        slug,
        clienteNome: dados.clienteNome,
        clienteTelefone: dados.clienteTelefone,
        barbeiroId: dados.barbeiroId,
        servicoId: dados.servicoId,
        data: dados.data,
        horario: dados.horario,
        observacao: dados.observacao,
      });

      if (!resultado.ok) {
        setErro(resultado.erro);
        return;
      }

      // ============================================================
      // O HORÁRIO QUE ACABOU DE SER MARCADO SOME DA LISTA
      // ============================================================
      //
      // Sem isto, "Marcar outro horário" voltava para um dia desenhado ANTES
      // desta marcação: o próprio horário continuava livre na lista e na
      // faixa. Quem tentasse de novo levava a recusa do banco — a trava
      // `agendamento_sem_sobreposicao` segura, e isso está testado —, mas
      // levar recusa por um horário que a tela acabou de oferecer é a tela
      // mentindo, não o banco protegendo.
      //
      // Escrevemos no cache ANTES de pedir o dia de novo, e os dois são
      // precisos: o `setQueryData` é instantâneo e não depende de rede (a
      // marcação ACABOU de ser confirmada pelo servidor, então sabemos que
      // ela existe), e o `invalidateQueries` reconcilia com o servidor,
      // trazendo junto o que OUTRAS pessoas marcaram enquanto esta estava
      // preenchendo o nome.
      const chaveDoDia = chaves.agendarPublico.dia(slug, resultado.data);

      clienteQuery.setQueryData<AgendaPublica | null>(chaveDoDia, (velho) =>
        velho
          ? {
              ...velho,
              ocupados: [
                ...velho.ocupados,
                {
                  barbeiroId: dados.barbeiroId,
                  horario: resultado.horario,
                  duracaoMin: servico?.duracaoMin ?? 30,
                },
              ],
            }
          : velho,
      );

      clienteQuery.invalidateQueries({ queryKey: chaveDoDia });

      setPronto({ data: resultado.data, horario: resultado.horario });
    } catch (causa) {
      console.error("[BARBOS] o agendamento não completou:", causa);
      setErro(
        "Não consegui falar com o servidor. Recarregue a página e tente de novo.",
      );
    } finally {
      setPendente(false);
    }
  }

  /**
   * A conversa no WhatsApp da barbearia, com o recado já escrito.
   *
   * `null` quando a barbearia não cadastrou telefone — e aí a tela nem
   * oferece, em vez de abrir conversa com ninguém.
   *
   * Mora aqui em cima, e não lá dentro do `if (pronto)`: hook não pode
   * nascer depois de um `return`.
   */
  const avisoNoWhats = useMemo(() => {
    if (!pronto) return null;

    // A montagem mora em `recadoDoAgendamento` (lib), fora do componente:
    // a escolha do destino tem três saídas e o texto muda junto com ela,
    // e isso precisa ser testável sem abrir navegador.
    return recadoDoAgendamento({
      nomeDaBarbearia: agenda.barbearia.nome,
      telefoneDaBarbearia: agenda.barbearia.telefone,
      barbeiro: agenda.barbeiros.find((x) => x.id === barbeiroId) ?? null,
      clienteNome,
      clienteTelefone,
      diaPorExtenso: diaComSemana(pronto.data),
      horario: pronto.horario,
      nomeDoServico: servico?.nome ?? null,
    });
  }, [
    pronto,
    agenda.barbearia,
    agenda.barbeiros,
    barbeiroId,
    clienteNome,
    clienteTelefone,
    servico,
  ]);

  /**
   * Leva o cliente para o WhatsApp assim que o horário entra.
   *
   * No celular isto ABRE O APLICATIVO e a página fica viva atrás: voltando
   * ao navegador, a confirmação ainda está lá. No computador a aba navega
   * para o WhatsApp Web, que é o mesmo destino.
   *
   * O botão lá embaixo continua existindo e não é redundância: se o
   * aparelho não tiver WhatsApp, se a pessoa voltar sem mandar, ou se o
   * navegador segurar a navegação, ela precisa de um jeito de tentar de
   * novo. Redirecionamento automático sem saída é armadilha.
   */
  useEffect(() => {
    if (!avisoNoWhats) return;
    window.location.href = avisoNoWhats.link;
  }, [avisoNoWhats]);

  // Confirmação fica NA PÁGINA, não em toast: o cliente precisa reler o dia e
  // a hora, e um recado que some em quatro segundos não serve pra isso.
  if (pronto) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-4 rounded-lg border border-confirmado/40 bg-confirmado-fundo p-6 text-center">
        <CalendarCheck className="size-10 text-confirmado" aria-hidden="true" />
        <div>
          <h2 className="text-xl font-bold">Horário marcado</h2>
          <p className="mt-1 text-muted-foreground">
            {diaComSemana(pronto.data)} às{" "}
            <span data-numero className="font-semibold text-foreground">
              {pronto.horario}
            </span>
            {" — "}
            {agenda.barbearia.nome}.
          </p>
        </div>
        {avisoNoWhats ? (
          <>
            <p className="text-sm text-muted-foreground">
              Abrindo o WhatsApp para você avisar{" "}
              <span className="font-medium text-foreground">
                {avisoNoWhats.para}
              </span>
              . Se não abrir sozinho, toque no botão abaixo.
            </p>
            <Button asChild size="lg" className="w-full sm:w-auto">
              <a
                href={avisoNoWhats.link}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle />
                Avisar {avisoNoWhats.para} no WhatsApp
              </a>
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Anote aí: não enviamos confirmação por mensagem ainda. Se precisar
            desmarcar, fale com a barbearia.
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setPronto(null);
            setClienteNome("");
            setClienteTelefone("");
            setObservacao("");
            setRodada((r) => r + 1);

            // O campo ainda aponta para o horário que ele mesmo acabou de
            // ocupar. Deixá-lo ali faria a tela voltar já com uma escolha
            // inválida — e o seletor o mostraria etiquetado "ocupado", o que
            // é honesto mas inútil: ninguém quer marcar de novo no mesmo
            // minuto. Pula para o próximo livre, como na primeira abertura.
            //
            // O relógio é lido AQUI, dentro do clique, e nunca no render:
            // ler no render faz o HTML do servidor discordar da hidratação.
            const proximo = proximoHorarioLivre({
              data,
              duracaoMin: servico?.duracaoMin ?? 30,
              barbeiroId,
              agendamentos: ocupados,
              configuracao,
              agora: ehHoje(data) ? agoraNaBarbearia() : null,
            });
            if (proximo) setHorario(proximo);
          }}
        >
          <CalendarPlus />
          Marcar outro horário
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="min-w-0">
        <FormularioAgendamento
          key={rodada}
          publico
          buscarCliente={(telefone) => buscarClientePublico(slug, telefone)}
          clienteNome={clienteNome}
          aoMudarClienteNome={setClienteNome}
          clienteTelefone={clienteTelefone}
          aoMudarClienteTelefone={setClienteTelefone}
          barbeiroId={barbeiroId}
          aoMudarBarbeiroId={setBarbeiroId}
          barbeiros={agenda.barbeiros.map((b) => ({
            ...b,
            // O formulário pede `Barbeiro` completo, onde o telefone é
            // obrigatório. Aqui ele pode faltar (0039), e aí desce vazio:
            // o seletor usa id e nome, mais nada.
            telefone: b.telefone ?? "",
          }))}
          servicoId={servicoId}
          aoMudarServicoId={setServicoId}
          data={data}
          aoMudarData={setData}
          horario={horario}
          aoMudarHorario={setHorario}
          observacao={observacao}
          aoMudarObservacao={setObservacao}
          servicos={agenda.servicos}
          configuracao={configuracao}
          ocupacao={ocupados}
          diaFechado={fechado}
          barbeiroNaoAtende={barbeiroNaoAtende}
          erro={erro}
          aoSalvar={enviar}
        />

        <Button
          type="submit"
          size="lg"
          form={ID_FORMULARIO_AGENDAMENTO}
          className="mt-5 w-full sm:w-auto"
          disabled={
            pendente || agenda.servicos.length === 0 || fechado || barbeiroNaoAtende
          }
        >
          {pendente ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
          Confirmar horário
        </Button>

        <p className="mt-3 text-sm text-muted-foreground">
          Seu nome e telefone vão para a barbearia, que usa para atender você.{" "}
          <Link
            href="/privacidade#clientes"
            className="font-semibold text-foreground underline underline-offset-4"
          >
            Política de Privacidade
          </Link>
        </p>

        {agenda.servicos.length === 0 ? (
          <Alerta tom="aviso" className="mt-4">
            Esta barbearia ainda não cadastrou serviços. Fale com ela pelo
            balcão.
          </Alerta>
        ) : null}
      </div>

      {/* No celular a faixa do dia aparece INTEIRA e quem rola é a página.
          Tinha teto de 28rem aqui e rolagem própria só de `lg` pra cima: o
          dia era cortado às 15h e não havia como descer — nem por dentro,
          que não rolava, nem por fora, porque o corte era deste `div`.
          Uma rolagem só, a da página, é também o que o polegar espera numa
          tela pública. De `lg` pra cima continua painel de altura fixa, com
          a faixa rolando por dentro. */}
      <div className="flex flex-col rounded-lg border border-border lg:max-h-[34rem] lg:overflow-hidden">
        {fechado || barbeiroNaoAtende ? (
          <EstadoVazio
            icone={CalendarX}
            titulo="Sem horários nesse dia"
            descricao={
              fechado
                ? "Escolha outra data para ver os horários livres."
                : "Escolha outra data, ou outro barbeiro."
            }
            className="border-0"
          />
        ) : (
          <LinhaDoTempoDia
            data={data}
            horario={horario}
            duracaoMin={servico?.duracaoMin ?? 30}
            agendamentos={ocupados}
            configuracao={configuracao}
            servico={servico}
            aoEscolherHorario={setHorario}
          />
        )}
        {isFetching && !fechado ? (
          <p
            role="status"
            className="border-t border-border px-4 py-2 text-xs text-muted-foreground"
          >
            Atualizando os horários deste dia…
          </p>
        ) : null}
      </div>
    </div>
  );
}
