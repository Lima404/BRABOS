"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, RefreshCw } from "lucide-react";

import { BarraSuperior } from "@/components/agenda/barra-superior";
import { CalendarioFC } from "@/components/agenda/calendario-fc";
import { DialogoComanda } from "@/components/agenda/dialogo-comanda";
import { DialogoConfiguracao } from "@/components/agenda/dialogo-configuracao";
import { DialogoHorariosBarbeiro } from "@/components/agenda/dialogo-horarios-barbeiro";
import { DialogoLinkAgendamento } from "@/components/agenda/dialogo-link-agendamento";
import { DialogoNovoAgendamento } from "@/components/agenda/dialogo-novo-agendamento";
import {
  concluirPelaComanda,
  mudarEstadoAgendamento,
  mudarEstadoDeVariosAgendamentos,
} from "@/app/(sistema)/agenda/acoes";
import { Legenda } from "@/components/agenda/legenda";
import { PainelDia } from "@/components/agenda/painel-dia";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { buscarAgendaDoMes, buscarConfiguracao } from "@/lib/agenda/api";
import {
  lerBarbeiroSalvo,
  salvarBarbeiroEscolhido,
} from "@/lib/agenda/barbeiro-salvo";
import {
  bloqueiosDoDia,
  configuracaoDoBarbeiro,
  diasBloqueados,
} from "@/lib/agenda/barbeiro";
import { podeGuardar } from "@/lib/cookies/consentimento";
import { buscarBarbeiros } from "@/lib/barbearia/api";
import { chaves } from "@/lib/query";
import {
  CONFIGURACAO_PADRAO,
  datasDeFolga,
  type Agendamento,
  type EstadoAgendamento,
} from "@/lib/agenda/tipos";
import { hojeNaBarbearia, mesISO } from "@/lib/formato";

export function Agenda({
  mesInicial,
  slug,
  proprioId,
}: {
  mesInicial: string;
  /** Apelido público da barbearia. Ausente = conta sem linha em `barbearias`. */
  slug?: string;
  /**
   * O barbeiro que está usando, com a conta dele (0052). Ele opera a agenda
   * de todos, mas não configura a casa: a engrenagem abre os horários DELE.
   */
  proprioId?: string;
}) {
  const [mes, setMes] = useState(mesInicial);
  // `hojeNaBarbearia()` e nao `new Date()`: o servidor renderiza esta tela
  // antes do navegador, e em producao ele roda em UTC. Com dois relogios
  // diferentes, servidor e cliente escreviam datas diferentes no painel do
  // dia — que e exatamente o erro de hidratacao "server rendered text didn't
  // match". Com o fuso fixado, os dois chegam na mesma string.
  const [dia, setDia] = useState(hojeNaBarbearia);
  const [servicosAtivos, setServicosAtivos] = useState<Set<string>>(new Set());
  /**
   * Agenda própria: quem está selecionado na barra.
   *
   * Começa em `null` nas DUAS pontas, mesmo havendo escolha salva. Ler o
   * localStorage aqui era o erro de hidratação: no servidor não existe
   * `window`, então vinha `null` e o seletor renderizava "Barbeiro"; no
   * navegador vinha "Pablo" já no primeiro render. Textos diferentes no mesmo
   * nó = React joga fora a árvore e refaz tudo no cliente.
   *
   * Quem lê o que ficou salvo é o `useSyncExternalStore` lá embaixo: no
   * servidor e na hidratação ele devolve `null`, e só depois o valor salvo.
   */
  const [barbeiroEscolhido, setBarbeiroEscolhido] = useState<string | null>(
    null,
  );

  // `sessao` sobe a cada abertura e vira `key` do conteudo do modal: assim os
  // campos renascem com o que esta no banco, sem efeito colateral.
  const [config, setConfig] = useState({ aberto: false, sessao: 0 });
  const [linkAberto, setLinkAberto] = useState(false);
  // `emEdicao` presente = o mesmo modal abre no modo editar. Um modal só
  // para os dois: o formulário é o mesmo, e duplicá-lo seria duplicar também
  // a linha do tempo e a checagem de conflito.
  const [novo, setNovo] = useState<{
    aberto: boolean;
    sessao: number;
    emEdicao?: Agendamento;
  }>({ aberto: false, sessao: 0 });
  // A comanda guarda o agendamento inteiro, e não só o id: o modal mostra
  // nome, horário e o preço congelado do serviço, que já vieram na lista.
  const [comanda, setComanda] = useState<{
    aberto: boolean;
    agendamento: Agendamento | null;
  }>({ aberto: false, agendamento: null });

  const { avisar } = useToast();
  const clienteQuery = useQueryClient();

  function abrirConfiguracao() {
    setConfig((c) => ({ aberto: true, sessao: c.sessao + 1 }));
  }

  function abrirNovoAgendamento() {
    setNovo((n) => ({
      aberto: true,
      sessao: n.sessao + 1,
      emEdicao: undefined,
    }));
  }

  function abrirEdicao(agendamento: Agendamento) {
    setNovo((n) => ({
      aberto: true,
      sessao: n.sessao + 1,
      emEdicao: agendamento,
    }));
  }

  // Concluir deixou de ser um toque só: primeiro abre a comanda, o barbeiro
  // confere com o cliente o que ele consumiu, e só então fecha. É ali que o
  // valor é dito em voz alta.
  function abrirComanda(agendamento: Agendamento) {
    setComanda({ aberto: true, agendamento });
  }

  // ============================================================
  // A chave vira na hora, e a verdade chega depois
  // ============================================================
  //
  // O estado da chave sai da agenda do mês, que é cache do React Query.
  // Sem isto, o caminho era: toque -> ação de servidor -> resposta ->
  // invalidar -> refetch do mês inteiro -> só então a chave virava. Em
  // 4G de rua isso é mais de um segundo de chave parada, e a pessoa toca
  // de novo achando que não pegou.
  //
  // Agora o cache muda PRIMEIRO. Se a gravação falhar, o palpite é
  // desfeito e o aviso diz o que houve — e, dê certo ou errado, o
  // `onSettled` busca a verdade do banco por cima.
  const chaveDoMes = chaves.agenda.mes(mes);

  type PalpiteAnterior = { anterior: Agendamento[] | undefined };

  async function virarNoCache(
    ids: string[],
    estado: EstadoAgendamento,
  ): Promise<PalpiteAnterior> {
    // Um refetch já em voo chegaria DEPOIS e reescreveria o palpite com o
    // estado velho — a chave voltaria sozinha por um instante.
    await clienteQuery.cancelQueries({ queryKey: chaveDoMes });

    const anterior = clienteQuery.getQueryData<Agendamento[]>(chaveDoMes);
    const alvos = new Set(ids);

    clienteQuery.setQueryData<Agendamento[]>(chaveDoMes, (atual) =>
      (atual ?? []).map((a) => (alvos.has(a.id) ? { ...a, estado } : a)),
    );

    return { anterior };
  }

  function desfazerNoCache(contexto: PalpiteAnterior | undefined) {
    if (contexto?.anterior) {
      clienteQuery.setQueryData(chaveDoMes, contexto.anterior);
    }
  }

  function reconciliar() {
    clienteQuery.invalidateQueries({ queryKey: chaves.agenda.todas });
    // O dashboard conta o que está concluído: o número muda junto.
    clienteQuery.invalidateQueries({ queryKey: chaves.dashboard.todas });
  }

  const concluir = useMutation({
    // `precoCentavos` só vem quando o barbeiro mexeu no valor do serviço
    // na comanda — o desconto do balcão.
    mutationFn: ({ a, precoCentavos }: { a: Agendamento; precoCentavos?: number }) =>
      concluirPelaComanda(a.id, precoCentavos),
    onSuccess: (resultado, { a }) => {
      if (!resultado.ok) {
        avisar({
          tom: "erro",
          titulo: "Não consegui concluir",
          descricao: resultado.erro,
        });
        return;
      }
      setComanda((c) => ({ ...c, aberto: false }));
      clienteQuery.invalidateQueries({ queryKey: chaves.agenda.todas });
      // Pelo mesmo motivo da chave do cartão: concluir é o que faz o
      // atendimento e o consumo dele entrarem no caixa. Faltava aqui, e a
      // diferença só não aparecia porque ninguém tinha os dois caminhos.
      clienteQuery.invalidateQueries({ queryKey: chaves.dashboard.todas });
      avisar({
        tom: "sucesso",
        titulo: "Atendimento concluído",
        descricao: `${a.clienteNome} · ${a.horario}`,
      });
    },
    onError: (causa) => {
      console.error("[BARBOS] a ação não completou:", causa);
      avisar({
        tom: "erro",
        titulo: "Não consegui concluir",
        descricao: "Recarregue a página e tente de novo.",
      });
    },
  });

  /**
   * A chave do cartão: conclui e desconclui sem abrir nada.
   *
   * Separada da mutação `concluir` acima de propósito, e as duas convivem:
   * o BOTÃO Concluir abre a comanda primeiro, para o barbeiro conferir com
   * o cliente o que ele consumiu; a CHAVE fecha direto, porque quem acabou
   * de cortar e já sabe que não houve consumo não deveria passar por um
   * modal para dizer isso.
   *
   * Desconcluir volta para `agendado`, e não para o estado anterior: não
   * guardamos histórico de estado, e inventar "confirmado" porque era isso
   * antes seria chute. `agendado` é o estado base e não afirma nada que
   * não se saiba.
   *
   * Tem CONSEQUÊNCIA NO DINHEIRO nos dois sentidos: `vendas_no_caixa`
   * (0026) só conta a venda pendurada num atendimento concluído. Por isso o
   * aviso de reabertura diz isso em letras, em vez de só confirmar o gesto.
   */
  const alternarConclusao = useMutation({
    mutationFn: ({ a, concluir }: { a: Agendamento; concluir: boolean }) =>
      mudarEstadoAgendamento(a.id, concluir ? "concluido" : "agendado"),
    // A chave vira ANTES da ida ao servidor. Era o que a fazia parecer
    // travada: o estado dela vem da agenda do mês, e a agenda do mês só
    // mudava depois da resposta mais o refetch. O desenho era rápido; a
    // espera é que era longa.
    onMutate: async ({ a, concluir }) =>
      virarNoCache([a.id], concluir ? "concluido" : "agendado"),
    onSuccess: (resultado, { a, concluir }, contexto) => {
      if (!resultado.ok) {
        desfazerNoCache(contexto);
        avisar({
          tom: "erro",
          titulo: concluir ? "Não consegui concluir" : "Não consegui reabrir",
          descricao: resultado.erro,
        });
        return;
      }

      avisar({
        tom: "sucesso",
        titulo: concluir ? "Atendimento concluído" : "Atendimento reaberto",
        descricao: concluir
          ? `${a.clienteNome} · ${a.horario}`
          : "Enquanto estiver reaberto, o que foi consumido nele não conta no caixa.",
      });
    },
    onError: (causa, _entrada, contexto) => {
      console.error("[BARBOS] a ação não completou:", causa);
      desfazerNoCache(contexto);
      avisar({
        tom: "erro",
        titulo: "Não consegui mudar o atendimento",
        descricao: "Recarregue a página e tente de novo.",
      });
    },
    // Sempre: o palpite otimista é substituído pela verdade do banco, dê
    // certo ou dê errado. É o que impede um erro de rede de deixar a tela
    // afirmando algo que não aconteceu.
    onSettled: reconciliar,
  });

  /**
   * A chave do CABEÇALHO: fecha ou reabre o dia inteiro.
   *
   * O painel já manda só os ids que vão mudar, então fechar um dia com seis
   * de oito já concluídos escreve duas linhas.
   *
   * O aviso diz o número que VOLTOU DO BANCO, não o que foi pedido: id que
   * não é desta barbearia simplesmente não casa no `update`, e repetir o
   * pedido como se fosse o resultado seria a tela inventando um número.
   */
  const fecharODia = useMutation({
    mutationFn: ({ ids, concluir }: { ids: string[]; concluir: boolean }) =>
      mudarEstadoDeVariosAgendamentos(
        ids,
        concluir ? "concluido" : "agendado",
      ),
    onMutate: async ({ ids, concluir }) =>
      virarNoCache(ids, concluir ? "concluido" : "agendado"),
    onSuccess: (resultado, { concluir }, contexto) => {
      if (!resultado.ok) {
        desfazerNoCache(contexto);
        avisar({
          tom: "erro",
          titulo: concluir
            ? "Não consegui concluir o dia"
            : "Não consegui reabrir o dia",
          descricao: resultado.erro,
        });
        return;
      }

      const quantos = resultado.quantos;
      avisar({
        tom: "sucesso",
        titulo: concluir ? "Dia concluído" : "Dia reaberto",
        descricao: concluir
          ? `${quantos} ${quantos === 1 ? "atendimento fechado" : "atendimentos fechados"}.`
          : `${quantos} ${quantos === 1 ? "atendimento voltou" : "atendimentos voltaram"} para agendado. O consumo deles sai do caixa até concluir de novo.`,
      });
    },
    onError: (causa, _entrada, contexto) => {
      console.error("[BARBOS] a ação não completou:", causa);
      desfazerNoCache(contexto);
      avisar({
        tom: "erro",
        titulo: "Não consegui mudar o dia",
        descricao: "Recarregue a página e tente de novo.",
      });
    },
    onSettled: reconciliar,
  });

  const { data, isPending, isError, error, refetch, isRefetching } = useQuery({
    queryKey: chaves.agenda.mes(mes),
    queryFn: () => buscarAgendaDoMes(mes),
  });

  const { data: ajustes } = useQuery({
    queryKey: chaves.agenda.configuracao,
    queryFn: buscarConfiguracao,
  });

  const { data: barbeirosData, isError: equipeFalhou } = useQuery({
    queryKey: chaves.barbearia.barbeiros,
    queryFn: buscarBarbeiros,
  });

  const barbeiros = useMemo(() => barbeirosData ?? [], [barbeirosData]);

  // A escolha salva no navegador. `null` no servidor e na hidratação (o
  // terceiro argumento), então o HTML dos dois lados bate; logo depois o
  // React relê e o seletor mostra o salvo.
  const barbeiroSalvo = useSyncExternalStore(
    assinarBarbeiroSalvo,
    lerBarbeiroSalvo,
    () => null,
  );

  // Quem a agenda mostra é CALCULADO, não guardado: o escolhido nesta
  // visita, senão o salvo, desde que ainda esteja na equipe; senão o
  // primeiro. Era um efeito que copiava isso para o estado — um render a
  // mais a cada carga da equipe. Enquanto a lista carrega, fica `null`, e o
  // salvo não é apagado (apagar era o que perdia a escolha no F5).
  //
  // O barbeiro com conta sempre abre na dele. O salvo é do NAVEGADOR, que
  // pode ser o do balcão, com a última escolha de outra pessoa.
  const preferido = barbeiroEscolhido ?? proprioId ?? barbeiroSalvo;
  const barbeiroId =
    preferido && barbeiros.some((b) => b.id === preferido)
      ? preferido
      : (barbeiros[0]?.id ?? null);

  function escolherBarbeiro(id: string) {
    setBarbeiroEscolhido(id);
    if (!proprioId && podeGuardar("agenda")) salvarBarbeiroEscolhido(id);
  }

  const configuracao = ajustes?.configuracao ?? CONFIGURACAO_PADRAO;
  const servicos = useMemo(() => ajustes?.servicos ?? [], [ajustes]);
  const folgas = useMemo(() => ajustes?.folgas ?? [], [ajustes]);
  const diasDeFolga = useMemo(() => datasDeFolga(folgas), [folgas]);
  const horarios = useMemo(() => ajustes?.horarios ?? [], [ajustes]);
  const bloqueios = useMemo(() => ajustes?.bloqueios ?? [], [ajustes]);

  // O calendário sombreia pelo barbeiro escolhido: os dias dele, e as
  // folgas dele junto com as da casa (0052).
  const configuracaoVisivel = useMemo(
    () =>
      configuracaoDoBarbeiro(
        configuracao,
        horarios.find((h) => h.barbeiroId === barbeiroId),
      ),
    [configuracao, horarios, barbeiroId],
  );
  const folgasVisiveis = useMemo(
    () => new Set([...diasDeFolga, ...diasBloqueados(bloqueios, barbeiroId)]),
    [diasDeFolga, bloqueios, barbeiroId],
  );
  const proprio = barbeiros.find((b) => b.id === proprioId);

  // Desativado nao entra na legenda nem no filtro; o agendamento antigo dele
  // continua aparecendo no calendario, com a cor que tinha.
  const servicosVisiveis = useMemo(
    () => servicos.filter((s) => s.ativo),
    [servicos],
  );

  const agendamentos = useMemo(() => data ?? [], [data]);

  const visiveis = useMemo(() => {
    let lista = agendamentos;
    if (barbeiroId) {
      lista = lista.filter(
        (a) => !a.barbeiroId || a.barbeiroId === barbeiroId,
      );
    }
    if (servicosAtivos.size > 0) {
      lista = lista.filter((a) => servicosAtivos.has(a.servico.id));
    }
    return lista;
  }, [agendamentos, barbeiroId, servicosAtivos]);

  const doDia = useMemo(
    () => visiveis.filter((a) => a.data === dia),
    [visiveis, dia],
  );

  // Contagem sempre sobre o mês inteiro, não sobre o filtro: senão o número
  // de cada chip zeraria assim que outro chip fosse selecionado.
  const contagens = useMemo(() => {
    const c: Record<string, number> = {};
    for (const a of agendamentos) {
      c[a.servico.id] = (c[a.servico.id] ?? 0) + 1;
    }
    return c;
  }, [agendamentos]);

  function mudarMes(passo: -1 | 1) {
    const [ano, m] = mes.split("-").map(Number);
    setMes(mesISO(new Date(ano, m - 1 + passo, 1)));
  }

  function irParaHoje() {
    // Mesmo relógio do estado inicial — senão "Hoje" levaria para outro dia
    // depois das 21h em produção, que é justamente o fim do expediente.
    const hoje = hojeNaBarbearia();
    setMes(hoje.slice(0, 7));
    setDia(hoje);
  }

  function alternarServico(id: string) {
    setServicosAtivos((antes) => {
      const novo = new Set(antes);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  if (isError) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-center">
        <p className="font-semibold">A agenda não carregou</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          {error instanceof Error
            ? error.message
            : "Verifique a conexão e tente de novo."}
        </p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => refetch()}
          disabled={isRefetching}
        >
          <RefreshCw className={isRefetching ? "animate-spin" : undefined} />
          Tentar de novo
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <BarraSuperior
        mes={mes}
        aoIrParaHoje={irParaHoje}
        aoMudarMes={mudarMes}
        aoConfigurar={abrirConfiguracao}
        aoCriarLink={slug ? () => setLinkAberto(true) : undefined}
        aoNovoAgendamento={abrirNovoAgendamento}
        totalNoMes={visiveis.length}
        barbeiros={barbeiros}
        doBarbeiro={Boolean(proprioId)}
        barbeiroId={barbeiroId}
        aoMudarBarbeiro={escolherBarbeiro}
        equipeFalhou={equipeFalhou}
      />

      {isPending ? (
        <div
          role="status"
          aria-label="Carregando agenda"
          className="h-12 animate-pulse rounded-lg border border-border bg-card"
        />
      ) : (
        <Legenda
          servicos={servicosVisiveis}
          ativos={servicosAtivos}
          aoAlternar={alternarServico}
          aoLimpar={() => setServicosAtivos(new Set())}
          contagens={contagens}
          aoConfigurar={proprioId ? undefined : abrirConfiguracao}
        />
      )}

      {/* No celular o painel do dia vem PRIMEIRO, e o calendário embaixo. A
          lista de hoje é o que o barbeiro consulta entre um cliente e outro;
          o calendário é navegação, usada quando ele quer outro dia. Deixar a
          navegação na frente obrigava a rolar a grade inteira do mês pra
          chegar no trabalho.

          No desktop cabem os dois lado a lado e a ordem volta ao normal, com
          o calendário na coluna larga — daí o `order` só a partir de `lg`.
          A ordem do DOM é a do celular de propósito: `order` muda o desenho,
          não a leitura, e é o celular que tem que bater. */}
      {/* A coluna do dia era de 19rem e apertava: o nome do cliente
          cortava no meio e a linha de "4 agendamentos · R$ 120,00" quebrava
          em duas. 24rem resolve as duas e ainda sobra largura de mês cheio
          para o calendário, que é quem fica com o resto. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
        <div className="lg:order-2">
          <PainelDia
            dia={dia}
            agendamentos={doDia}
            bloqueios={bloqueiosDoDia(bloqueios, barbeiroId, dia)}
            aoNovoAgendamento={abrirNovoAgendamento}
            aoEditar={abrirEdicao}
            aoConcluir={abrirComanda}
            aoAlternarConclusao={(a, concluir) =>
              alternarConclusao.mutate({ a, concluir })
            }
            aoConcluirODia={(ids, concluir) =>
              fecharODia.mutate({ ids, concluir })
            }
            fechandoODia={fecharODia.isPending}
          />
        </div>

        <div className="min-w-0 lg:order-1">
          <CalendarioFC
            mes={mes}
            agendamentos={visiveis}
            diaSelecionado={dia}
            aoSelecionarDia={setDia}
            aoMudarMes={setMes}
            configuracao={configuracaoVisivel}
            folgas={folgasVisiveis}
          />
        </div>
      </div>

      {/* Alcance do polegar: no celular a ação principal fica no rodapé.
          `barra-fixa-celular` levanta o aviso de cookies (globals.css). */}
      <div className="barra-fixa-celular fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:hidden">
        <Button size="lg" className="w-full" onClick={abrirNovoAgendamento}>
          <CalendarPlus />
          Novo agendamento
        </Button>
      </div>

      {!proprioId ? (
        <DialogoConfiguracao
          aberto={config.aberto}
          sessao={config.sessao}
          aoMudarAberto={(aberto) => setConfig((c) => ({ ...c, aberto }))}
          configuracao={configuracao}
          servicos={servicos}
          folgas={folgas}
        />
      ) : proprio ? (
        <DialogoHorariosBarbeiro
          aberto={config.aberto}
          sessao={config.sessao}
          aoMudarAberto={(aberto) => setConfig((c) => ({ ...c, aberto }))}
          barbeiro={proprio}
          proprio
          casa={configuracao}
          horario={horarios.find((h) => h.barbeiroId === proprioId)}
          bloqueios={bloqueios}
        />
      ) : null}

      {slug ? (
        <DialogoLinkAgendamento
          aberto={linkAberto}
          aoMudarAberto={setLinkAberto}
          slug={slug}
          semEquipe={barbeiros.length === 0}
          semServico={servicosVisiveis.length === 0}
        />
      ) : null}

      <DialogoComanda
        aberto={comanda.aberto}
        aoMudarAberto={(aberto) => setComanda((c) => ({ ...c, aberto }))}
        agendamento={comanda.agendamento}
        aoConcluir={(precoCentavos) => {
          if (comanda.agendamento) {
            concluir.mutate({ a: comanda.agendamento, precoCentavos });
          }
        }}
        concluindo={concluir.isPending}
      />

      <DialogoNovoAgendamento
        aberto={novo.aberto}
        sessao={novo.sessao}
        aoMudarAberto={(aberto) => setNovo((n) => ({ ...n, aberto }))}
        diaInicial={dia}
        emEdicao={novo.emEdicao}
        servicos={servicosVisiveis}
        barbeiros={barbeiros}
        equipeFalhou={equipeFalhou}
        barbeiroIdInicial={barbeiroId}
        agendamentos={agendamentos}
        configuracao={configuracao}
        folgas={diasDeFolga}
        horarios={horarios}
        bloqueios={bloqueios}
      />
    </div>
  );
}

/**
 * Avisa quando a escolha salva muda em OUTRA aba (evento `storage`). Na
 * mesma aba quem muda é `escolherBarbeiro`, que já atualiza o estado.
 */
function assinarBarbeiroSalvo(avisar: () => void) {
  window.addEventListener("storage", avisar);
  return () => window.removeEventListener("storage", avisar);
}
