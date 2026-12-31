"use client";

import { useCallback, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ListFilter, PencilLine, RefreshCw } from "lucide-react";

import { CartoesBalanco } from "@/components/dashboard/cartoes-balanco";
import { ComparativoMeses } from "@/components/dashboard/comparativo-meses";
import { DialogoFiltrosDashboard } from "@/components/dashboard/dialogo-filtros";
import { DialogoRegistroManual } from "@/components/dashboard/dialogo-registro-manual";
import { Rosca, type Fatia } from "@/components/dashboard/rosca";
import { Button } from "@/components/ui/button";
import { buscarConfiguracao } from "@/lib/agenda/api";
import { buscarBarbeiros } from "@/lib/barbearia/api";
import { buscarResumoDashboard } from "@/lib/dashboard/api";
import { useCoresDoGrafico } from "@/lib/dashboard/cores";
import {
  atributosDoFiltro,
  chaveDoIntervalo,
  filtroDaBusca,
  filtroParaBusca,
  intervaloDoFiltro,
  resumoDoFiltro,
  type FiltroDashboard,
  type NomesDoFiltro,
} from "@/lib/dashboard/filtros";
import { RESUMO_VAZIO } from "@/lib/dashboard/tipos";
import { buscarProdutos } from "@/lib/estoque/api";
import { chaves } from "@/lib/query";
import { mesPorExtenso, moeda } from "@/lib/formato";

/**
 * O dashboard.
 *
 * Filtros (período, serviços, barbeiros, só loja) mudam a query — a RPC
 * `resumo_dashboard` (0016) devolve os números do recorte.
 *
 * O FILTRO NÃO MORA AQUI: mora na URL. Este componente só lê. Foi o que
 * destravou favoritar um recorte, recarregar sem perder a escolha, mandar
 * o link pronto para o sócio e usar o botão voltar para desfazer — com o
 * filtro num `useState` o voltar saía do dashboard inteiro.
 */
export function Dashboard({
  mes,
  contaId,
}: {
  mes: string;
  /** De quem é o contador do Registro manual guardado neste aparelho. */
  contaId: string | null;
}) {
  const cores = useCoresDoGrafico();
  const [filtrosAberto, setFiltrosAberto] = useState(false);
  const [registroAberto, setRegistroAberto] = useState(false);

  const caminho = usePathname();
  const busca = useSearchParams();
  const filtro = useMemo(() => filtroDaBusca(busca, mes), [busca, mes]);

  /**
   * Aplicar = trocar a URL.
   *
   * `history.pushState` e não `router.push`: o App Router enxerga a troca
   * e o `useSearchParams` acima re-renderiza, mas o SERVIDOR não é
   * visitado de novo. Com `router.push` cada clique em "Aplicar filtros"
   * mandaria a página rodar `resumo_dashboard` no servidor enquanto o
   * React Query já está buscando a mesma coisa no navegador — duas idas ao
   * banco para um número só. `push` e não `replace` porque o voltar
   * desfazer o filtro é metade da graça de ele estar na URL.
   */
  const aplicar = useCallback(
    (novo: FiltroDashboard) => {
      const qs = filtroParaBusca(novo, mes).toString();
      // Reaplicar o mesmo recorte não merece uma parada a mais no botão
      // voltar.
      if (qs === busca.toString()) return;
      window.history.pushState(null, "", qs ? `${caminho}?${qs}` : caminho);
    },
    [busca, caminho, mes],
  );

  const intervalo = useMemo(
    () => intervaloDoFiltro(filtro, mes),
    [filtro, mes],
  );
  const chaveFiltro = useMemo(() => chaveDoIntervalo(intervalo), [intervalo]);

  const { data, isPending, isError, error, refetch, isRefetching } = useQuery({
    queryKey: chaves.dashboard.resumo(chaveFiltro),
    queryFn: () => buscarResumoDashboard(intervalo),
  });

  const resumo = data ?? RESUMO_VAZIO;

  // O MESMO número que o rodapé do diálogo mostra em fichas. Contava
  // grupos antes ("serviços" valia 1 com cinco marcados), e a partir do
  // momento em que as fichas aparecem lado a lado os dois precisam bater —
  // badge "2" sobre uma lista de cinco fichas é um dos dois mentindo.
  // Aqui não há nomes em mãos, e nem precisa: só o tamanho da lista.
  const criterios = atributosDoFiltro(filtro, mes).length;

  // As listas existem só para escrever o nome do que foi escolhido. Cada uma
  // é buscada apenas quando há filtro daquele tipo: quem abre o dashboard sem
  // filtrar nada não paga nenhuma requisição a mais por isto. Quando o
  // diálogo já esteve aberto, as três vêm do cache e nem vão à rede.
  const { data: ajustes } = useQuery({
    queryKey: chaves.agenda.configuracao,
    queryFn: buscarConfiguracao,
    enabled: filtro.servicoIds.length > 0,
  });
  const { data: barbeiros } = useQuery({
    queryKey: chaves.barbearia.barbeiros,
    queryFn: buscarBarbeiros,
    enabled: filtro.barbeiroIds.length > 0,
  });
  const { data: produtos } = useQuery({
    queryKey: chaves.estoque.produtos,
    queryFn: buscarProdutos,
    enabled: filtro.produtoIds.length > 0,
  });

  const nomesDoFiltro = useMemo<NomesDoFiltro>(
    () => ({
      servicos: new Map((ajustes?.servicos ?? []).map((s) => [s.id, s.nome])),
      barbeiros: new Map((barbeiros ?? []).map((b) => [b.id, b.nome])),
      produtos: new Map((produtos ?? []).map((p) => [p.id, p.nome])),
    }),
    [ajustes, barbeiros, produtos],
  );

  const fraseFiltro = resumoDoFiltro(filtro, mes, nomesDoFiltro);

  // Um lado só sai do recorte quando o OUTRO foi marcado sozinho: marcar
  // serviço E produto é pedir os dois, não uma contradição. Espelha
  // `v_sem_servicos` / `v_sem_loja` da migração 0030 — se mudar lá, muda aqui.
  const semServicos =
    filtro.soLoja ||
    (filtro.produtoIds.length > 0 && filtro.servicoIds.length === 0);
  const semLoja =
    filtro.servicoIds.length > 0 && filtro.produtoIds.length === 0;

  const rotuloPeriodo = useMemo(() => {
    if (filtro.periodo === "mes" && (!filtro.mes || filtro.mes === mes)) {
      return mesPorExtenso(mes);
    }
    if (fraseFiltro) return fraseFiltro;
    return mesPorExtenso(mes);
  }, [filtro, fraseFiltro, mes]);

  const fatiasDeServico = useMemo<Fatia[]>(
    () =>
      resumo.servicos.map((s) => ({
        nome: s.nome,
        valor: s.quantidade,
        detalhe: moeda(s.totalCentavos),
        cor: cores.porNome[s.cor],
      })),
    [resumo.servicos, cores],
  );

  const fatiasDeProduto = useMemo<Fatia[]>(
    () =>
      resumo.produtos.map((p, i) => ({
        nome: p.nome,
        valor: p.quantidade,
        detalhe: moeda(p.totalCentavos),
        cor: cores.paleta[i % cores.paleta.length],
      })),
    [resumo.produtos, cores],
  );

  if (isError) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-center">
        <p className="font-semibold">O dashboard não carregou</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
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

  if (isPending) {
    return (
      <div
        role="status"
        aria-label="Carregando o dashboard"
        className="flex flex-col gap-6"
      >
        <div className="grid gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-lg border border-border bg-card"
            />
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="h-80 animate-pulse rounded-lg border border-border bg-card" />
          <div className="h-80 animate-pulse rounded-lg border border-border bg-card" />
        </div>
        <div className="h-96 animate-pulse rounded-lg border border-border bg-card" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">
            {rotuloPeriodo} — só o que já foi atendido e pago.
            {fraseFiltro && filtro.periodo === "mes" && filtro.mes === mes ? (
              <>
                {" "}
                <span className="text-foreground">Filtro: {fraseFiltro}</span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {/* Primeiro e em destaque: na barbearia que não usa agenda, este
              botão é o ÚNICO jeito de o número existir. Quem usa agenda
              nunca precisa dele. */}
          <Button type="button" onClick={() => setRegistroAberto(true)}>
            <PencilLine />
            Registro manual
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setFiltrosAberto(true)}
          >
            <ListFilter />
            Filtros
            {criterios > 0 ? (
              <span
                data-numero
                className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground"
              >
                {criterios}
              </span>
            ) : null}
          </Button>
          <Button
            variant="ghost"
            onClick={() => refetch()}
            disabled={isRefetching}
          >
            <RefreshCw className={isRefetching ? "animate-spin" : undefined} />
            Atualizar
          </Button>
        </div>
      </header>

      <CartoesBalanco resumo={resumo} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Rosca
          titulo={semServicos ? "Serviços" : "Serviços do período"}
          descricao="Qual serviço tem mais procura — e quanto cada um rendeu."
          fatias={fatiasDeServico}
          totalRotulo="atendimentos"
          vazio={
            filtro.soLoja
              ? "Filtro só loja — serviços ficam de fora."
              : semServicos
                ? "Filtro por produto — a cadeira fica de fora."
                : "Nenhum atendimento concluído neste recorte."
          }
        />

        <Rosca
          titulo="Produtos vendidos"
          descricao="Do mais saído ao que fica na prateleira."
          fatias={fatiasDeProduto}
          totalRotulo="itens"
          // Rosca vazia sem explicação é indistinguível de "não vendeu
          // nada". Com filtro de serviço a loja ficou de fora de propósito,
          // e é isso que precisa estar escrito no lugar do gráfico.
          vazio={
            semLoja
              ? "Filtro por serviço — a loja fica de fora."
              : "Nenhum produto vendido neste recorte."
          }
        />
      </div>

      <ComparativoMeses meses={resumo.meses} />

      <DialogoRegistroManual
        contaId={contaId}
        aberto={registroAberto}
        aoMudarAberto={setRegistroAberto}
      />

      <DialogoFiltrosDashboard
        aberto={filtrosAberto}
        aoMudarAberto={setFiltrosAberto}
        valor={filtro}
        mesAtual={mes}
        aoAplicar={aplicar}
      />
    </div>
  );
}
