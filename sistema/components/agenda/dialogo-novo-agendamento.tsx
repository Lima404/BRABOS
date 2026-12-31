"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Loader2, Trash2 } from "lucide-react";

import {
  ajustarComanda,
  atualizarAgendamento,
  buscarClienteDaAgenda,
  criarAgendamento,
  excluirAgendamento,
  soltarHorarioFixo,
  type DadosAgendamento,
  type Resultado,
} from "@/app/(sistema)/agenda/acoes";
import {
  BlocoHorarioFixo,
  useConferenciaDoFixo,
  type RascunhoDoFixo,
} from "@/components/agenda/bloco-horario-fixo";
import { ConsumoDoAtendimento } from "@/components/agenda/consumo-do-atendimento";
import {
  FormularioAgendamento,
  ID_FORMULARIO_AGENDAMENTO,
} from "@/components/agenda/formulario-agendamento";
import { LinhaDoTempoDia } from "@/components/agenda/linha-do-tempo-dia";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  linhaDoItem,
  mudancasDoConsumo,
  type LinhaConsumo,
} from "@/lib/agenda/comanda";
import { conflitoCom, mensagemDeConflito } from "@/lib/agenda/conflitos";
import {
  atendeNoDiaDaSemana,
  cabeNoExpediente,
  mensagemForaDoExpediente,
  noPassoDaAgenda,
  passoDaAgenda,
  proximoHorarioLivre,
} from "@/lib/agenda/horarios";
import {
  bloqueioComoAgendamento,
  bloqueioPorExtenso,
  bloqueiosDoDia,
  configuracaoDoBarbeiro,
  type BloqueioDoBarbeiro,
  type HorarioDoBarbeiro,
} from "@/lib/agenda/barbeiro";
import { buscarComanda } from "@/lib/agenda/api";
import { buscarProdutos } from "@/lib/estoque/api";
import { chaves } from "@/lib/query";
import type {
  Agendamento,
  ConfiguracaoAgenda,
  Servico,
} from "@/lib/agenda/tipos";
import type { Barbeiro } from "@/lib/barbearia/tipos";
import { descricaoDoPasso } from "@/lib/agenda/tipos";
import {
  agoraNaBarbearia,
  dataISO,
  diaComSemana,
  digitosDoTelefone,
  ehHoje,
  mascararTelefone,
  moeda,
  sanitizarNome,
} from "@/lib/formato";
import { cn } from "@/lib/utils";

/**
 * Modal de novo agendamento em duas colunas (referência tipo CRM/Outlook):
 * formulário à esquerda, linha do tempo do dia à direita.
 *
 * `sessao` remonta o conteúdo a cada abertura — data e horário nascem do
 * contexto da agenda, sem efeito colateral. E o horário nasce no PRÓXIMO
 * VAGO, não na abertura da loja: às 15h com a manhã cheia, "09:00" seria só
 * uma correção a mais para quem está atendendo.
 */
export function DialogoNovoAgendamento({
  aberto,
  sessao,
  aoMudarAberto,
  diaInicial,
  emEdicao,
  servicos,
  barbeiros,
  equipeFalhou,
  barbeiroIdInicial,
  agendamentos,
  configuracao: casa,
  folgas,
  horarios,
  bloqueios,
}: {
  aberto: boolean;
  sessao: number;
  aoMudarAberto: (aberto: boolean) => void;
  /** AAAA-MM-DD — pré-preenche a data com o dia do painel. */
  diaInicial: string;
  /** Presente = editando esse agendamento; ausente = marcando um novo. */
  emEdicao?: Agendamento;
  servicos: Servico[];
  barbeiros: Barbeiro[];
  /** A leitura da equipe falhou — diferente de "não tem equipe". */
  equipeFalhou?: boolean;
  /** Barbeiro selecionado na barra da agenda — pré-preenche o form. */
  barbeiroIdInicial: string | null;
  /** Do mês carregado — a linha do tempo filtra pelo dia escolhido. */
  agendamentos: Agendamento[];
  configuracao: ConfiguracaoAgenda;
  /** Datas AAAA-MM-DD em que a barbearia não abre (migração 0020). */
  folgas: Set<string>;
  /** Horário e bloqueio de cada barbeiro (0052). */
  horarios: HorarioDoBarbeiro[];
  bloqueios: BloqueioDoBarbeiro[];
}) {
  return (
    <Conteudo
      key={sessao}
      aberto={aberto}
      aoMudarAberto={aoMudarAberto}
      diaInicial={diaInicial}
      emEdicao={emEdicao}
      servicos={servicos}
      barbeiros={barbeiros}
      equipeFalhou={equipeFalhou}
      barbeiroIdInicial={barbeiroIdInicial}
      agendamentos={agendamentos}
      configuracao={casa}
      folgas={folgas}
      horarios={horarios}
      bloqueios={bloqueios}
    />
  );
}

/** AAAA-MM-DD do dia seguinte, no calendário. */
function diaSeguinte(data: string): string {
  const [a, m, d] = data.split("-").map(Number);
  return dataISO(new Date(a, m - 1, d + 1));
}

function Conteudo({
  aberto,
  aoMudarAberto,
  diaInicial,
  emEdicao,
  servicos,
  barbeiros,
  equipeFalhou,
  barbeiroIdInicial,
  agendamentos,
  configuracao: casa,
  folgas,
  horarios,
  bloqueios,
}: {
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
  diaInicial: string;
  emEdicao?: Agendamento;
  servicos: Servico[];
  barbeiros: Barbeiro[];
  /** A leitura da equipe falhou — diferente de "não tem equipe". */
  equipeFalhou?: boolean;
  barbeiroIdInicial: string | null;
  agendamentos: Agendamento[];
  configuracao: ConfiguracaoAgenda;
  folgas: Set<string>;
  /** Horário e bloqueio de cada barbeiro (0052). */
  horarios: HorarioDoBarbeiro[];
  bloqueios: BloqueioDoBarbeiro[];
}) {
  const clienteQuery = useQueryClient();
  const { avisar } = useToast();

  const [clienteNome, setClienteNome] = useState(
    sanitizarNome(emEdicao?.clienteNome ?? ""),
  );
  const [clienteTelefone, setClienteTelefone] = useState(
    mascararTelefone(emEdicao?.clienteTelefone ?? ""),
  );
  /**
   * Nasce VAZIO quando ninguém escolheu ainda.
   *
   * O `barbeiros[0]?.id` saiu daqui: ele fazia o campo começar no primeiro
   * da lista, e quem não mexesse nele marcava com um barbeiro que não
   * escolheu. O que fica é o que a PESSOA já escolheu — o barbeiro do
   * agendamento em edição, ou o filtro que ela aplicou na barra da agenda.
   */
  const [barbeiroId, setBarbeiroId] = useState(
    emEdicao?.barbeiroId ?? barbeiroIdInicial ?? "",
  );
  // O expediente do barbeiro ESCOLHIDO: os horários oferecidos, a faixa do
  // dia e a recusa saem todos daqui (0052).
  const configuracao = useMemo(
    () =>
      configuracaoDoBarbeiro(
        casa,
        horarios.find((h) => h.barbeiroId === barbeiroId),
      ),
    [casa, horarios, barbeiroId],
  );
  // Vazio num agendamento novo, como o barbeiro: a pessoa escolhe.
  const [servicoId, setServicoId] = useState(emEdicao?.servico.id ?? "");
  const [data, setData] = useState(emEdicao?.data ?? diaInicial);
  const [horario, setHorario] = useState(() => {
    if (emEdicao) return emEdicao.horario;

    // Só lê o relógio com o modal ABERTO. Este conteúdo existe no render do
    // servidor com `aberto` falso, e ali `agoraNaBarbearia()` daria uma hora
    // que o navegador não repete um instante depois — hidratação quebrada
    // pelo mesmo motivo do seletor de barbeiro. Como a `key={sessao}` remonta
    // tudo a cada abertura, o cálculo acontece na hora certa: quando a pessoa
    // clica em "Novo agendamento".
    if (!aberto) return configuracao.abre;

    const duracaoMin =
      servicos.find((s) => s.id === servicoId)?.duracaoMin ?? 30;

    // Sem vaga hoje (dia cheio ou já passou de fechar) o campo volta para a
    // abertura: o dia escolhido é que está errado, e trocar a data é o
    // conserto — sugerir 18:45 num expediente que acabou seria pior.
    return (
      proximoHorarioLivre({
        data: diaInicial,
        duracaoMin,
        barbeiroId,
        agendamentos: [
          ...agendamentos,
          ...bloqueiosDoDia(bloqueios, barbeiroId, diaInicial).map((b) =>
            bloqueioComoAgendamento(b, diaInicial),
          ),
        ],
        configuracao,
        agora: ehHoje(diaInicial) ? agoraNaBarbearia() : null,
      }) ?? configuracao.abre
    );
  });
  const [observacao, setObservacao] = useState(emEdicao?.observacao ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [fixo, setFixo] = useState<RascunhoDoFixo>({
    fixar: false,
    intervalo: emEdicao?.fixo?.intervaloSemanas ?? 1,
    alcance: "este",
  });
  const jaEhFixo = Boolean(emEdicao?.fixo);
  // Excluir é irreversível e mora ao lado de um "Cancelar" que significa
  // outra coisa. Dois toques, com o aviso no meio.
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);

  // ---- consumo (só na edição) ----
  const consulta = useQuery({
    queryKey: chaves.agenda.comanda(emEdicao?.id ?? ""),
    queryFn: () => buscarComanda(emEdicao!.id),
    enabled: Boolean(emEdicao) && aberto,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: produtos } = useQuery({
    queryKey: chaves.estoque.produtos,
    queryFn: buscarProdutos,
    enabled: Boolean(emEdicao) && aberto,
  });

  const originais = useMemo(() => consulta.data ?? [], [consulta.data]);

  // O que está GRAVADO, não o rascunho: excluir desfaz o que já foi salvo, e
  // é isso que o aviso precisa nomear.
  const unidadesLancadas = useMemo(
    () => originais.reduce((s, i) => s + i.quantidade, 0),
    [originais],
  );
  const totalLancado = useMemo(
    () => originais.reduce((s, i) => s + i.precoCentavos * i.quantidade, 0),
    [originais],
  );

  // `null` = ninguém mexeu ainda, então a tela mostra o que veio do banco.
  // Sem efeito de sincronia: não dá para editar antes de carregar (o bloco
  // mostra esqueleto), então o rascunho nunca nasce de dado velho.
  const [rascunho, setRascunho] = useState<LinhaConsumo[] | null>(null);
  const linhas = useMemo(
    () => rascunho ?? originais.map(linhaDoItem),
    [rascunho, originais],
  );

  const vendaveis = useMemo(
    () => (produtos ?? []).filter((p) => p.precoCentavos > 0 && p.unidades >= 1),
    [produtos],
  );

  const servico = useMemo(
    () => servicos.find((s) => s.id === servicoId),
    [servicos, servicoId],
  );

  function aoEscrever(resultado: Resultado) {
    if (!resultado.ok) {
      setErro(resultado.erro);

      // Horário ocupado sobe como toast além do rodapé: este modal é alto e
      // tem duas colunas, e o recado do rodapé pode estar fora da vista de
      // quem acabou de mexer na faixa de horários do lado direito.
      if (resultado.motivo === "conflito") {
        avisar({
          tom: "erro",
          titulo: "Horário ocupado",
          descricao: resultado.erro,
        });
      }
      return;
    }

    setErro(null);
    clienteQuery.invalidateQueries({ queryKey: chaves.agenda.todas });
    // O consumo mexe em estoque: sem isto a tela de Estoque continuaria
    // mostrando a unidade que acabou de sair da prateleira.
    clienteQuery.invalidateQueries({ queryKey: chaves.estoque.todas });
    aoMudarAberto(false);
    const quando = `${clienteNome.trim()} · ${data.split("-").reverse().join("/")} às ${horario}`;
    avisar({
      tom: resultado.alerta ? "aviso" : "sucesso",
      titulo: emEdicao ? "Agendamento atualizado" : "Agendamento marcado",
      descricao: resultado.aviso ? `${quando}. ${resultado.aviso}` : quando,
    });
  }

  const semRede = (causa: unknown) => {
    console.error("[BARBOS] a ação não completou:", causa);
    setErro(
      "Não consegui falar com o servidor. Recarregue a página e tente de novo.",
    );
  };

  const gravar = useMutation({
    mutationFn: async (dados: DadosAgendamento): Promise<Resultado> => {
      if (!emEdicao) return criarAgendamento(dados);

      const salvo = await atualizarAgendamento(emEdicao.id, dados);
      if (!salvo.ok) return salvo;

      const mudancas = mudancasDoConsumo(originais, linhas);
      if (mudancas.length === 0) return salvo;

      const consumo = await ajustarComanda(emEdicao.id, mudancas);

      // Os dois lados não são uma transação só: o agendamento já foi gravado
      // quando o consumo falha. Dizer isso é melhor que um "não consegui
      // salvar" que faria a pessoa refazer o que já está salvo.
      if (!consumo.ok) {
        return {
          ok: false,
          erro: `O agendamento foi salvo, mas o consumo não: ${consumo.erro}`,
        };
      }

      return salvo.aviso ? salvo : consumo;
    },
    onSuccess: aoEscrever,
    onError: semRede,
  });

  const apagar = useMutation({
    mutationFn: (eOsProximos: boolean) =>
      excluirAgendamento(emEdicao!.id, eOsProximos),
    onSuccess: (resultado) => {
      if (!resultado.ok) {
        setErro(resultado.erro);
        setConfirmandoExclusao(false);
        return;
      }

      clienteQuery.invalidateQueries({ queryKey: chaves.agenda.todas });
      // O dashboard soma agendamento concluído: sem isto o balanço do mês
      // continuaria contando um atendimento que não existe mais.
      clienteQuery.invalidateQueries({ queryKey: chaves.dashboard.todas });
      // E o consumo lançado nele voltou pra prateleira (migração 0026).
      clienteQuery.invalidateQueries({ queryKey: chaves.estoque.todas });
      aoMudarAberto(false);

      const quando = `${emEdicao!.data.split("-").reverse().join("/")} às ${emEdicao!.horario}`;

      avisar({
        tom: "sucesso",
        titulo: "Agendamento excluído",
        descricao: resultado.aviso
          ? `${emEdicao!.clienteNome} · ${quando}. ${resultado.aviso}`
          : `${emEdicao!.clienteNome} · ${quando}`,
      });
    },
    onError: semRede,
  });

  const soltar = useMutation({
    // "Soltar" vale do dia SEGUINTE ao que a regra pediu: este fica.
    mutationFn: () =>
      soltarHorarioFixo(
        emEdicao!.fixo!.id,
        diaSeguinte(emEdicao!.fixo!.dataOriginal),
      ),
    onSuccess: (resultado) => {
      if (!resultado.ok) {
        setErro(resultado.erro);
        return;
      }
      clienteQuery.invalidateQueries({ queryKey: chaves.agenda.todas });
      aoMudarAberto(false);
      avisar({
        tom: "sucesso",
        titulo: "Horário solto",
        descricao: `${emEdicao!.clienteNome} · ${emEdicao!.horario}. ${resultado.aviso ?? ""}`,
      });
    },
    onError: semRede,
  });

  const temTelefone = digitosDoTelefone(clienteTelefone).length >= 10;
  const valeRegra = jaEhFixo ? fixo.alcance === "proximos" : fixo.fixar;
  const conferencia = useConferenciaDoFixo({
    ligada: aberto && valeRegra,
    barbeiroId,
    servicoId,
    data,
    horario,
    intervalo: fixo.intervalo,
    agendamentoId: emEdicao?.id,
  });

  /** Folga e pausa do barbeiro escolhido, no dia escolhido (0052). */
  const doDiaBloqueado = useMemo(
    () => bloqueiosDoDia(bloqueios, barbeiroId, data),
    [bloqueios, barbeiroId, data],
  );

  function tentarSalvar(dados: DadosAgendamento) {
    // Na ordem dos campos: o telefone é o primeiro (0042). Aqui na agenda
    // ele é OPCIONAL (0047): o avulso que chegou na porta nem sempre deixa
    // número, e sem ele o agendamento guarda só o nome. Mas meio digitado
    // é erro: campo opcional não pode virar lixo.
    const digitos = digitosDoTelefone(dados.clienteTelefone);
    if (digitos.length > 0 && (digitos.length < 10 || digitos.length > 11)) {
      setErro("Informe o telefone do cliente com DDD (10 ou 11 dígitos).");
      return;
    }
    if (dados.clienteNome.trim().length === 0) {
      setErro("Informe o nome do cliente.");
      return;
    }
    if (!dados.barbeiroId) {
      setErro("Selecione um barbeiro.");
      return;
    }
    if (valeRegra && digitos.length === 0) {
      setErro("Para fixar o horário, informe o telefone do cliente.");
      return;
    }
    if (!dados.servicoId) {
      setErro("Escolha o serviço.");
      return;
    }
    if (!dados.data) {
      setErro("Informe a data.");
      return;
    }
    if (!dados.horario) {
      setErro("Informe o horário.");
      return;
    }
    // Aviso antes do servidor, que recusa de novo: aqui dá pra dizer ONDE
    // desmarcar, e o servidor só sabe que o dia está fechado.
    if (folgas.has(dados.data)) {
      const frase =
        "Esse dia está marcado como folga. Desmarque em Configurar agenda ou escolha outra data.";
      setErro(frase);
      avisar({ tom: "erro", titulo: "Dia de folga", descricao: frase });
      return;
    }

    // Antes do expediente e antes do conflito: horário fora da grade é o
    // erro mais fácil de cometer digitando, e o mais fácil de corrigir —
    // dizer isso primeiro poupa a pessoa de ler três recusas em fila.
    if (!noPassoDaAgenda(dados.horario, configuracao)) {
      const frase = `Esta agenda marca ${descricaoDoPasso(
        passoDaAgenda(configuracao),
      )}. Escolha um horário da grade, ou mude o intervalo em Configurar agenda.`;
      setErro(frase);
      avisar({ tom: "erro", titulo: "Horário fora da grade", descricao: frase });
      return;
    }

    // Só ao MARCAR, nunca ao editar. Editar um atendimento que já aconteceu
    // hoje é rotina — lançar o consumo, corrigir a observação, concluir —, e
    // uma recusa aqui transformaria isso em "não dá". Quem está marcando
    // horário novo é que não pode escolher o que já passou.
    if (!emEdicao && ehHoje(dados.data)) {
      const agora = agoraNaBarbearia();
      if (dados.horario < agora) {
        const frase = `Esse horário já passou — agora são ${agora}. Escolha um mais tarde, ou outra data.`;
        setErro(frase);
        avisar({ tom: "erro", titulo: "Horário no passado", descricao: frase });
        return;
      }
    }

    const duracao = servico?.duracaoMin ?? 30;
    // Mesmo dia, hora, barbeiro e duração: a pessoa mexeu em outra coisa, e
    // a folga marcada depois não pode travar a edição de quem já estava lá.
    const mudouDeLugar =
      !emEdicao ||
      emEdicao.data !== dados.data ||
      emEdicao.horario !== dados.horario ||
      emEdicao.barbeiroId !== dados.barbeiroId ||
      emEdicao.duracaoMin !== duracao;

    if (mudouDeLugar && configuracao.faixas && !atendeNoDiaDaSemana(dados.data, configuracao)) {
      const frase = `Esse barbeiro não atende em ${diaComSemana(dados.data)}. Escolha outra data, ou outro barbeiro.`;
      setErro(frase);
      avisar({ tom: "erro", titulo: "Barbeiro não atende", descricao: frase });
      return;
    }

    if (!cabeNoExpediente(dados.horario, duracao, mudouDeLugar ? configuracao : casa)) {
      const frase = mensagemForaDoExpediente(configuracao);
      setErro(frase);
      avisar({
        tom: "erro",
        titulo: "Fora do expediente",
        descricao: frase,
      });
      return;
    }

    // Aviso antes de ir ao servidor: aqui dá pra dizer QUEM ocupa o horário,
    // coisa que o erro do banco não conta. A barreira de verdade continua
    // sendo a restrição `agendamento_sem_sobreposicao` — esta checagem é
    // conveniência, e some quando a data escolhida está fora do mês
    // carregado, caso em que o servidor recusa do mesmo jeito.
    const jaOcupado = conflitoCom(
      {
        data: dados.data,
        horario: dados.horario,
        duracaoMin: duracao,
        barbeiroId: dados.barbeiroId,
      },
      agendamentos,
      // Editando, o agendamento não pode conflitar consigo mesmo: sem isto,
      // trocar só a observação seria recusado pelo próprio horário.
      emEdicao?.id,
    );

    const bloqueio = mudouDeLugar
      ? doDiaBloqueado.find((b) =>
          conflitoCom(
            {
              data: dados.data,
              horario: dados.horario,
              duracaoMin: duracao,
              barbeiroId: dados.barbeiroId,
            },
            [bloqueioComoAgendamento(b, dados.data)],
          ),
        )
      : undefined;
    if (bloqueio) {
      const frase = `Esse barbeiro não atende nesse horário: ${bloqueioPorExtenso(bloqueio).toLowerCase()}.`;
      setErro(frase);
      avisar({ tom: "erro", titulo: "Horário bloqueado", descricao: frase });
      return;
    }

    if (jaOcupado) {
      const frase = mensagemDeConflito(jaOcupado);
      setErro(frase);
      avisar({ tom: "erro", titulo: "Horário ocupado", descricao: frase });
      return;
    }

    // O banco recusa igual; aqui a pessoa lê antes de o dia ser gravado.
    if (valeRegra && conferencia.data && !conferencia.data.abre) {
      setErro(
        "A barbearia não atende nesse dia da semana e horário, então não dá para fixar. Escolha outro, ou ajuste em Configurar agenda.",
      );
      return;
    }

    setErro(null);
    gravar.mutate({
      ...dados,
      fixar: !jaEhFixo && fixo.fixar ? fixo.intervalo : undefined,
      proximos: jaEhFixo && fixo.alcance === "proximos" ? fixo.intervalo : undefined,
    });
  }

  const semServico = servicos.length === 0;
  const semBarbeiro = barbeiros.length === 0;

  const doBarbeiro = useMemo(
    () =>
      barbeiroId
        ? agendamentos.filter((a) => a.barbeiroId === barbeiroId)
        : agendamentos,
    [agendamentos, barbeiroId],
  );

  /**
   * O que ocupa a agenda deste barbeiro — uma lista só para a faixa do dia e
   * para o seletor de horário.
   *
   * Editando, o próprio agendamento sai: senão o horário dele sumiria da
   * lista no instante em que a pessoa abrisse a edição, e mudar só a
   * observação viraria uma caça ao horário perdido.
   */
  const ocupacao = useMemo(
    () => [
      ...doDiaBloqueado.map((b) => bloqueioComoAgendamento(b, data)),
      ...(emEdicao
        ? doBarbeiro.filter((x) => x.id !== emEdicao.id)
        : doBarbeiro),
    ],
    [doBarbeiro, emEdicao, doDiaBloqueado, data],
  );

  return (
    <Modal
      aberto={aberto}
      aoMudarAberto={aoMudarAberto}
      tamanho="cheio"
      titulo={emEdicao ? "Editar agendamento" : "Novo agendamento"}
      descricao="Quem vem, o que faz e a que horas — a faixa da direita mostra o dia."
      classNameCorpo="flex flex-col p-0 lg:overflow-hidden"
      rodape={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => aoMudarAberto(false)}
            disabled={gravar.isPending || apagar.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            size="lg"
            form={ID_FORMULARIO_AGENDAMENTO}
            disabled={
              gravar.isPending || apagar.isPending || semServico || semBarbeiro
            }
          >
            {gravar.isPending ? <Loader2 className="animate-spin" /> : null}
            <CalendarPlus />
            {!jaEhFixo && fixo.fixar
              ? emEdicao
                ? "Salvar e fixar"
                : "Agendar e fixar"
              : emEdicao
                ? "Salvar"
                : "Agendar"}
          </Button>
        </>
      }
    >
      {/* Uma rolagem so no celular: o formulario e a faixa do dia fluem
          dentro do corpo do modal. Ate aqui cada um tinha a SUA rolagem, e
          empilhados no telefone viravam duas janelinhas — a faixa ficava
          com ~264px e o formulario com ~113px, entao o dedo que tentava
          descer o formulario rolava a faixa. De `lg` pra cima sao duas
          colunas lado a lado e aí cada uma rola sozinha, como antes. */}
      <div className="grid flex-1 grid-cols-1 lg:min-h-[28rem] lg:grid-cols-[minmax(0,1fr)_17.5rem] xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 p-4 sm:p-5 lg:min-h-0 lg:overflow-y-auto">
          <FormularioAgendamento
            clienteNome={clienteNome}
            aoMudarClienteNome={setClienteNome}
            clienteTelefone={clienteTelefone}
            aoMudarClienteTelefone={setClienteTelefone}
            telefoneObrigatorio={false}
            buscarCliente={(telefone) => buscarClienteDaAgenda(telefone)}
            nomeDoCadastro={emEdicao?.nomeNoCadastro}
            barbeiroId={barbeiroId}
            aoMudarBarbeiroId={setBarbeiroId}
            barbeiros={barbeiros}
            equipeFalhou={equipeFalhou}
            servicoId={servicoId}
            aoMudarServicoId={setServicoId}
            data={data}
            aoMudarData={setData}
            horario={horario}
            aoMudarHorario={setHorario}
            observacao={observacao}
            aoMudarObservacao={setObservacao}
            servicos={servicos}
            configuracao={configuracao}
            ocupacao={ocupacao}
            erro={erro}
            aoSalvar={tentarSalvar}
          />

          {/* Fica visível enquanto a data estiver na folga — não some com o
              próximo toque, porque o motivo continua valendo. */}
          {folgas.has(data) ? (
            <div className="mt-4">
              <Alerta tom="aviso" titulo="Esse dia é folga">
                A barbearia não abre em {diaComSemana(data)}. Escolha outra
                data, ou desmarque a folga em Configurar agenda.
              </Alerta>
            </div>
          ) : null}

          {!folgas.has(data) &&
          ((configuracao.faixas && !atendeNoDiaDaSemana(data, configuracao)) ||
            doDiaBloqueado.some((b) => !b.horaInicio)) ? (
            <div className="mt-4">
              <Alerta tom="aviso" titulo="Esse barbeiro não atende nesse dia">
                {diaComSemana(data)}: folga, ou fora dos dias dele. Escolha outra
                data, ou outro barbeiro.
              </Alerta>
            </div>
          ) : null}

          {/* Só aqui, na agenda: o link público usa o mesmo formulário, e o
              bloco fica fora dele de propósito. */}
          <div className="mt-5">
            <BlocoHorarioFixo
              jaEhFixo={jaEhFixo}
              rascunho={fixo}
              aoMudar={setFixo}
              data={data}
              horario={horario}
              barbeiro={barbeiros.find((b) => b.id === barbeiroId)?.nome ?? ""}
              temTelefone={temTelefone}
              conferencia={conferencia}
              soltando={soltar.isPending}
              desabilitado={gravar.isPending || apagar.isPending}
              aoSoltar={() => soltar.mutate()}
            />
          </div>

          {/* Fora do <form>: os botões de quantidade são do rascunho, e
              dentro do formulário eles disputariam o Enter com o Salvar. */}
          {emEdicao ? (
            <div className="mt-5">
              <ConsumoDoAtendimento
                linhas={linhas}
                aoMudarLinhas={setRascunho}
                produtos={vendaveis}
                carregando={consulta.isPending}
                erro={consulta.isError}
                desabilitado={gravar.isPending || apagar.isPending}
                concluido={emEdicao.estado === "concluido"}
              />
            </div>
          ) : null}

          {/* Excluir mora no CORPO, não no rodapé: no rodapé ele ficaria
              encostado no "Salvar" e no "Cancelar" — e "Cancelar" aqui
              significa "fechar sem salvar", não "desmarcar o cliente". Duas
              palavras parecidas com efeitos opostos, a um dedo de distância. */}
          {emEdicao ? (
            <div className="mt-5 flex flex-col gap-3 border-t border-border pt-5">
              {confirmandoExclusao ? (
                <>
                  <Alerta tom="erro" titulo="Excluir este agendamento?">
                    <div className="flex flex-col gap-1">
                      <p>
                        {emEdicao.clienteNome} ·{" "}
                        {diaComSemana(emEdicao.data)} às {emEdicao.horario}. O
                        registro some e não tem como voltar atrás.
                      </p>
                      {emEdicao.estado === "concluido" ? (
                        <p>
                          Este atendimento está <strong>concluído</strong>: o
                          valor dele sai do balanço do mês.
                        </p>
                      ) : null}
                      {originais.length > 0 ? (
                        <p>
                          O consumo lançado aqui sai junto:{" "}
                          <strong>
                            {unidadesLancadas} un. ({moeda(totalLancado)})
                          </strong>{" "}
                          {unidadesLancadas === 1 ? "volta" : "voltam"} para o
                          estoque
                          {emEdicao.estado === "concluido"
                            ? " e o valor sai do caixa"
                            : ""}
                          . Se a compra foi mesmo paga, lance de novo pela loja
                          como avulsa.
                        </p>
                      ) : null}
                    </div>
                  </Alerta>

                  {/* Três botões não cabem na linha: no horário fixo, um por linha. */}
                  <div
                    className={cn(
                      "flex flex-col gap-2",
                      !jaEhFixo && "sm:flex-row",
                    )}
                  >
                    <Button
                      type="button"
                      variant="destructive"
                      className={jaEhFixo ? undefined : "sm:flex-1"}
                      disabled={apagar.isPending}
                      onClick={() => apagar.mutate(false)}
                    >
                      {apagar.isPending ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <Trash2 />
                      )}
                      {jaEhFixo ? "Excluir só este dia" : "Excluir mesmo assim"}
                    </Button>
                    {jaEhFixo ? (
                      <Button
                        type="button"
                        variant="destructive"
                        className={jaEhFixo ? undefined : "sm:flex-1"}
                        disabled={apagar.isPending}
                        onClick={() => apagar.mutate(true)}
                      >
                        <Trash2 />
                        Excluir este e os próximos
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      className={jaEhFixo ? undefined : "sm:flex-1"}
                      disabled={apagar.isPending}
                      onClick={() => setConfirmandoExclusao(false)}
                    >
                      Manter agendamento
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Excluir apaga o registro. Para um cliente que desmarcou,
                    isso perde a informação de que ele desmarcou — e o mês que
                    vem vai querer saber quantos desmarcaram.
                  </p>
                  <Button
                    type="button"
                    variant="destructive"
                    className="sm:self-start"
                    disabled={gravar.isPending}
                    onClick={() => {
                      setErro(null);
                      setConfirmandoExclusao(true);
                    }}
                  >
                    <Trash2 />
                    Excluir agendamento
                  </Button>
                </>
              )}
            </div>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col border-t border-border lg:min-h-0 lg:overflow-hidden lg:border-t-0">
          <LinhaDoTempoDia
            data={data}
            horario={horario}
            duracaoMin={servico?.duracaoMin ?? 30}
            agendamentos={ocupacao}
            configuracao={configuracao}
            servico={servico}
            aoEscolherHorario={setHorario}
          />
        </div>
      </div>
    </Modal>
  );
}
