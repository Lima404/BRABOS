import "server-only";

import { criarClienteServidor } from "@/lib/supabase/servidor";
import {
  CONFIGURACAO_PADRAO,
  PASSO_PADRAO,
  ehPassoDeHorario,
  type Agendamento,
  type ConfiguracaoAgenda,
  type CorServico,
  type EstadoAgendamento,
  type Folga,
  type ItemDaComanda,
  type Servico,
} from "@/lib/agenda/tipos";
import {
  ehIntervaloDoFixo,
  type HorarioFixo,
  type PuloDoFixo,
} from "@/lib/agenda/horario-fixo";
import type { BloqueioDoBarbeiro, HorarioDoBarbeiro } from "@/lib/agenda/barbeiro";
import type { ConfiguracaoCompleta } from "@/lib/agenda/api";
import { mascararTelefone } from "@/lib/formato";

/**
 * Camada de dados da agenda — tabelas `agendamentos`, `servicos` e
 * `configuracao_agenda` (migrações 0002 e 0003).
 *
 * `server-only` garante erro de build se alguém importar num componente de
 * cliente. O RLS já limita as linhas à barbearia logada — por isso nenhuma
 * consulta aqui filtra barbearia_id na mão.
 */

/** O Postgres devolve `time` como HH:MM:SS; a UI quer HH:MM. */
function hhmm(valor: string): string {
  return valor.slice(0, 5);
}

// ============================================================
// Serviços
// ============================================================

type LinhaServico = {
  id: string;
  nome: string;
  preco_centavos: number;
  duracao_min: number;
  cor: CorServico;
  ativo: boolean;
  ordem: number;
};

function servicoDaLinha(l: LinhaServico): Servico {
  return {
    id: l.id,
    nome: l.nome,
    cor: l.cor,
    duracaoMin: l.duracao_min,
    precoCentavos: l.preco_centavos,
    ativo: l.ativo,
    ordem: l.ordem,
  };
}

const CAMPOS_SERVICO = "id, nome, preco_centavos, duracao_min, cor, ativo, ordem";

/**
 * O cardápio. Traz também os desativados: eles não entram na legenda, mas a
 * tela de configuração precisa mostrá-los para poder reativar.
 */
export async function listarServicos(): Promise<Servico[]> {
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from("servicos")
    .select(CAMPOS_SERVICO)
    .order("ordem", { ascending: true })
    .order("nome", { ascending: true });

  if (error) {
    console.error("[BARBOS] erro ao ler servicos:", error.message);
    throw new Error("Não foi possível carregar os serviços.");
  }

  return (data as LinhaServico[]).map(servicoDaLinha);
}

// ============================================================
// Configuração
// ============================================================

type LinhaConfiguracao = {
  dias_atendimento: number[];
  abre: string;
  fecha: string;
  por_turno: boolean | null;
  manha_abre: string | null;
  manha_fecha: string | null;
  tarde_abre: string | null;
  tarde_fecha: string | null;
  /** Null em conta anterior à migração 0031 — cai no padrão de 15. */
  passo_min: number | null;
};

function turnoDaLinha(
  abre: string | null,
  fecha: string | null,
  padrao: { abre: string; fecha: string },
) {
  if (abre && fecha) return { abre: hhmm(abre), fecha: hhmm(fecha) };
  return { ...padrao };
}

/**
 * Configuração da barbearia logada.
 *
 * Sem linha no banco devolve o padrão em vez de erro: a agenda tem que abrir
 * mesmo em conta criada antes da migração 0003.
 */
export async function obterConfiguracaoAgenda(): Promise<ConfiguracaoAgenda> {
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from("configuracao_agenda")
    .select(
      "dias_atendimento, abre, fecha, por_turno, manha_abre, manha_fecha, tarde_abre, tarde_fecha, passo_min",
    )
    .maybeSingle();

  if (error) {
    console.error("[BARBOS] erro ao ler configuracao_agenda:", error.message);
    throw new Error("Não foi possível carregar a configuração da agenda.");
  }

  if (!data) return CONFIGURACAO_PADRAO;

  const l = data as LinhaConfiguracao;
  const manha = turnoDaLinha(
    l.manha_abre,
    l.manha_fecha,
    CONFIGURACAO_PADRAO.manha,
  );
  const tarde = turnoDaLinha(
    l.tarde_abre,
    l.tarde_fecha,
    CONFIGURACAO_PADRAO.tarde,
  );

  return {
    diasAtendimento: [...l.dias_atendimento].sort((a, b) => a - b),
    abre: hhmm(l.abre),
    fecha: hhmm(l.fecha),
    porTurno: Boolean(l.por_turno),
    manha,
    tarde,
    passoMin: ehPassoDeHorario(l.passo_min) ? l.passo_min : PASSO_PADRAO,
  };
}

// ============================================================
// Folgas
// ============================================================

/**
 * Os dias avulsos em que a barbearia não abre (migração 0020).
 *
 * Traz TODAS, inclusive as que já passaram: o calendário navega para trás, e
 * um setembro que aparece aberto depois de a barbearia ter fechado no dia 7
 * conta uma história errada sobre o próprio histórico.
 *
 * Tabela minúscula por natureza — feriado e viagem se contam em dezenas por
 * ano, não em milhares. Se um dia deixar de ser, o corte é por intervalo de
 * datas, não por `limit`.
 */
export async function listarFolgas(): Promise<Folga[]> {
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from("folgas")
    .select("data")
    .order("data", { ascending: true });

  if (error) {
    console.error("[BARBOS] erro ao ler folgas:", error.code ?? "", error.message);

    // Tabela ausente (42P01) = a 0020 ainda não rodou. Devolve vazio em vez
    // de estourar: esta leitura vem grudada na configuração e no cardápio, e
    // derrubá-la levaria junto a legenda e a lista de serviços — a agenda
    // inteira quebrada por causa de um recurso que a barbearia nem usa ainda.
    //
    // Nada fica escondido: quem tentar MARCAR uma folga recebe o erro com o
    // nome do arquivo, e o log acima registra o código cru.
    if (error.code === "42P01") return [];

    throw new Error("Não foi possível carregar as folgas.");
  }

  return (data ?? []).map((l) => ({ data: l.data as string }));
}

// ============================================================
// Horário e bloqueio de cada barbeiro (0052)
// ============================================================

/** Sem a 0052, ou com erro: ninguém tem horário próprio, como era antes. */
async function listarDosBarbeiros(): Promise<{
  horarios: HorarioDoBarbeiro[];
  bloqueios: BloqueioDoBarbeiro[];
}> {
  const supabase = await criarClienteServidor();
  const [h, b] = await Promise.all([
    supabase
      .from("horarios_barbeiro")
      .select(
        "barbeiro_id, dias_atendimento, abre, fecha, por_turno, manha_abre, manha_fecha, tarde_abre, tarde_fecha",
      ),
    supabase
      .from("bloqueios_barbeiro")
      .select("id, barbeiro_id, tipo, inicio, fim, hora_inicio, hora_fim")
      .order("inicio", { ascending: true })
      .order("hora_inicio", { ascending: true }),
  ]);

  for (const erro of [h.error, b.error]) {
    // PGRST205 = tabela ausente. Outro erro não pode passar em silêncio: a
    // agenda ofereceria o dia de folga de alguém.
    if (erro && erro.code !== "PGRST205") {
      console.error("[BARBOS] erro ao ler horario dos barbeiros:", erro.message);
      throw new Error("Não foi possível carregar os horários dos barbeiros.");
    }
  }

  return {
    horarios: (h.data ?? []).map((l) => ({
      barbeiroId: l.barbeiro_id,
      diasAtendimento: [...l.dias_atendimento].sort((x, y) => x - y),
      abre: hhmm(l.abre),
      fecha: hhmm(l.fecha),
      porTurno: l.por_turno,
      manha: turnoDaLinha(l.manha_abre, l.manha_fecha, CONFIGURACAO_PADRAO.manha),
      tarde: turnoDaLinha(l.tarde_abre, l.tarde_fecha, CONFIGURACAO_PADRAO.tarde),
    })),
    bloqueios: (b.data ?? []).map((l) => ({
      id: l.id,
      barbeiroId: l.barbeiro_id,
      tipo: l.tipo,
      inicio: l.inicio,
      fim: l.fim,
      horaInicio: l.hora_inicio ? hhmm(l.hora_inicio) : null,
      horaFim: l.hora_fim ? hhmm(l.hora_fim) : null,
    })),
  };
}

/** Tudo o que `chaves.agenda.configuracao` guarda. */
export async function obterConfiguracaoCompleta(): Promise<ConfiguracaoCompleta> {
  const [configuracao, servicos, folgas, dosBarbeiros] = await Promise.all([
    obterConfiguracaoAgenda(),
    listarServicos(),
    listarFolgas(),
    listarDosBarbeiros(),
  ]);
  return { configuracao, servicos, folgas, ...dosBarbeiros };
}

// ============================================================
// Agendamentos
// ============================================================

type LinhaAgendamento = {
  id: string;
  /**
   * Só no agendamento antigo, de antes da 0037, que não tem telefone e por
   * isso não tem cliente. Os outros leem o nome do cadastro (0042).
   */
  cliente_nome: string | null;
  /** O cadastro do cliente. Null no agendamento antigo sem telefone. */
  cliente: { nome: string; telefone: string } | null;
  /** Quem é atendido, quando não é o dono do telefone (0042). */
  nome_atendido: string | null;
  data: string;
  horario: string;
  estado: EstadoAgendamento;
  observacao: string | null;
  preco_centavos: number | null;
  duracao_min: number | null;
  barbeiro_id: string | null;
  /** 0051. Ausentes num banco sem ela. */
  data_original?: string | null;
  fixo?: { id: string; intervalo_semanas: number; fim: string | null } | null;
  servico: {
    id: string;
    nome: string;
    cor: CorServico;
    duracao_min: number;
    preco_centavos: number;
  } | null;
};

/** Último dia do mês, em AAAA-MM-DD. */
function ultimoDia(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  const dia = new Date(ano, m, 0).getDate();
  return `${mes}-${String(dia).padStart(2, "0")}`;
}

const CAMPOS_DO_AGENDAMENTO =
  "id, cliente_nome, nome_atendido, cliente:clientes(nome, telefone)," +
  " data, horario, estado, observacao, preco_centavos, duracao_min, barbeiro_id," +
  " servico:servicos(id, nome, cor, duracao_min, preco_centavos)";

/** O vínculo com a regra do horário fixo (0051). */
const CAMPOS_DO_FIXO =
  ", data_original, fixo:horarios_fixos(id, intervalo_semanas, fim)";

/** Só a regra VIGENTE faz a data aparecer como fixa. */
function fixoDaLinha(l: LinhaAgendamento): Agendamento["fixo"] {
  if (!l.fixo || l.fixo.fim !== null || !l.data_original) return undefined;
  if (!ehIntervaloDoFixo(l.fixo.intervalo_semanas)) return undefined;
  return {
    id: l.fixo.id,
    intervaloSemanas: l.fixo.intervalo_semanas,
    dataOriginal: l.data_original,
  };
}

/** `mes` no formato AAAA-MM. */
export async function listarAgendamentosDoMes(
  mes: string,
): Promise<Agendamento[]> {
  const supabase = await criarClienteServidor();

  const ler = (extra: string) =>
    supabase
      .from("agendamentos")
      .select(CAMPOS_DO_AGENDAMENTO + extra)
      .gte("data", `${mes}-01`)
      .lte("data", ultimoDia(mes))
      .order("data", { ascending: true })
      .order("horario", { ascending: true });

  let { data, error } = await ler(CAMPOS_DO_FIXO);

  // Banco sem a 0051: a agenda abre igual, só não sabe o que é fixo.
  if (error && /data_original|horarios_fixos/.test(error.message)) {
    ({ data, error } = await ler(""));
  }

  if (error) {
    // Coluna barbeiro_id só existe depois da 0015 — tenta sem ela.
    if (
      error.message?.includes("barbeiro_id") ||
      error.code === "42703"
    ) {
      return listarAgendamentosDoMesSemBarbeiro(supabase, mes);
    }
    console.error("[BARBOS] erro ao ler agendamentos:", error.message);
    throw new Error("Não foi possível carregar a agenda.");
  }

  const linhas = data as unknown as LinhaAgendamento[];
  const orfaos = linhas.filter((l) => !l.servico);
  if (orfaos.length > 0) {
    // Só acontece se a conversão da 0003 tiver deixado linha sem serviço.
    console.error(
      `[BARBOS] ${orfaos.length} agendamento(s) sem serviço — ocultados. ` +
        "Rode 0003_servicos_e_configuracao.sql de novo.",
    );
  }

  return linhas
    .filter((l): l is LinhaAgendamento & { servico: NonNullable<LinhaAgendamento["servico"]> } =>
      Boolean(l.servico),
    )
    .map((l) => ({
      id: l.id,
      // Quem senta na cadeira: o atendido, se for outra pessoa; senão o
      // cadastro; e o nome antigo no agendamento sem telefone.
      clienteNome: l.nome_atendido ?? l.cliente?.nome ?? l.cliente_nome ?? "",
      nomeNoCadastro: l.cliente?.nome,
      // O banco guarda só os números (0042); a tela continua recebendo com
      // máscara, que é como a dona lê e como os campos já esperam.
      clienteTelefone: l.cliente ? mascararTelefone(l.cliente.telefone) : undefined,
      servico: {
        id: l.servico.id,
        nome: l.servico.nome,
        cor: l.servico.cor,
        duracaoMin: l.servico.duracao_min,
      },
      barbeiroId: l.barbeiro_id ?? undefined,
      data: l.data,
      horario: hhmm(l.horario),
      estado: l.estado,
      // Linha antiga sem preço congelado cai no preço atual do serviço. É a
      // única saída, e por isso a 0003 congela o que dá na hora de migrar.
      precoCentavos: l.preco_centavos ?? l.servico.preco_centavos,
      // Mesma queda de braço do preço: linha antiga sem cópia usa o valor
      // atual do serviço. Remendo de migração, não caminho normal.
      duracaoMin: l.duracao_min ?? l.servico.duracao_min,
      observacao: l.observacao ?? undefined,
      fixo: fixoDaLinha(l),
    }));
}

// ============================================================
// Horários fixos (0051)
// ============================================================

/** As regras vigentes da barbearia, na ordem da semana. */
export async function listarHorariosFixos(): Promise<HorarioFixo[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("meus_horarios_fixos");

  if (error) {
    console.error("[BARBOS] erro ao ler horarios fixos:", error.code ?? "", error.message);
    throw new Error(
      error.code === "PGRST202"
        ? "O horário fixo ainda não está ligado no banco. Rode a migração 0051."
        : "Não consegui carregar os horários fixos. Tente de novo.",
    );
  }

  return ((data ?? []) as {
    id: string;
    cliente: string;
    barbeiro: string;
    servico: string;
    inicio: string;
    horario: string;
    intervalo_semanas: number;
    proxima: string | null;
    pausado: boolean;
    pulos: PuloDoFixo[];
  }[]).map((l) => ({
    id: l.id,
    cliente: l.cliente,
    barbeiro: l.barbeiro,
    servico: l.servico,
    inicio: l.inicio,
    horario: l.horario,
    intervaloSemanas: ehIntervaloDoFixo(l.intervalo_semanas) ? l.intervalo_semanas : 1,
    proxima: l.proxima,
    pausado: l.pausado,
    pulos: l.pulos ?? [],
  }));
}

async function listarAgendamentosDoMesSemBarbeiro(
  supabase: Awaited<ReturnType<typeof criarClienteServidor>>,
  mes: string,
): Promise<Agendamento[]> {
  const { data, error } = await supabase
    .from("agendamentos")
    // Banco de antes da 0015 também não tem a 0042: aqui o nome ainda mora
    // no agendamento, e não há cadastro de cliente para ler.
    .select(
      "id, cliente_nome, data, horario, estado, observacao," +
        " preco_centavos, duracao_min," +
        " servico:servicos(id, nome, cor, duracao_min, preco_centavos)",
    )
    .gte("data", `${mes}-01`)
    .lte("data", ultimoDia(mes))
    .order("data", { ascending: true })
    .order("horario", { ascending: true });

  if (error) {
    console.error("[BARBOS] erro ao ler agendamentos:", error.message);
    throw new Error("Não foi possível carregar a agenda.");
  }

  const linhas = data as unknown as Omit<
    LinhaAgendamento,
    "barbeiro_id" | "cliente" | "nome_atendido"
  >[];

  return linhas
    .filter((l): l is typeof l & { servico: NonNullable<typeof l.servico> } =>
      Boolean(l.servico),
    )
    .map((l) => ({
      id: l.id,
      clienteNome: l.cliente_nome ?? "",
      servico: {
        id: l.servico.id,
        nome: l.servico.nome,
        cor: l.servico.cor,
        duracaoMin: l.servico.duracao_min,
      },
      data: l.data,
      horario: hhmm(l.horario),
      estado: l.estado,
      precoCentavos: l.preco_centavos ?? l.servico.preco_centavos,
      duracaoMin: l.duracao_min ?? l.servico.duracao_min,
      observacao: l.observacao ?? undefined,
    }));
}

// ============================================================
// Comanda
// ============================================================

type LinhaVendaDoAgendamento = {
  id: string;
  itens_venda:
    | {
        id: string;
        nome: string;
        preco_centavos: number;
        quantidade: number;
      }[]
    | null;
};

/**
 * O que o cliente consumiu durante um atendimento.
 *
 * São as compras da loja lançadas neste agendamento (migração 0009).
 * Cancelada não entra: comanda cobra o que ficou de pé.
 *
 * Uma linha por lançamento — iguais NÃO são somados. Juntar deixaria a
 * comanda mais curta, mas tiraria a identidade de cada linha, e sem ela a
 * edição do consumo não sabe qual das compras mexer.
 *
 * O RLS de `vendas` já limita à barbearia logada, então nada aqui filtra
 * barbearia na mão.
 */
export async function listarItensDoAgendamento(
  agendamentoId: string,
): Promise<ItemDaComanda[]> {
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from("vendas")
    .select("id, itens_venda(id, nome, preco_centavos, quantidade)")
    .eq("agendamento_id", agendamentoId)
    .eq("status", "confirmada");

  if (error) {
    console.error("[BARBOS] erro ao ler a comanda:", error.message);
    throw new Error("Não foi possível carregar os itens do atendimento.");
  }

  const itens: ItemDaComanda[] = [];

  for (const venda of (data ?? []) as unknown as LinhaVendaDoAgendamento[]) {
    for (const item of venda.itens_venda ?? []) {
      itens.push({
        id: item.id,
        nome: item.nome,
        quantidade: item.quantidade,
        precoCentavos: item.preco_centavos,
      });
    }
  }

  return itens.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
