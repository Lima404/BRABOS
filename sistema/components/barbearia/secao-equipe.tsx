"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  Check,
  Clock,
  Loader2,
  MailPlus,
  Pencil,
  RefreshCw,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";

import {
  desativarBarbeiro,
  salvarBarbeiro,
} from "@/app/(sistema)/barbearia/acoes";
import { listarAcessos } from "@/app/(sistema)/barbearia/acoes-convite";
import { DialogoHorariosBarbeiro } from "@/components/agenda/dialogo-horarios-barbeiro";
import {
  BotaoCopiarMensagem,
  ConfirmarCancelamentoDoConvite,
  DialogoConvite,
} from "@/components/barbearia/convite-de-barbeiro";
import { Alerta } from "@/components/ui/alerta";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { buscarBarbeiros } from "@/lib/barbearia/api";
import { buscarConfiguracao } from "@/lib/agenda/api";
import type { Barbeiro, ConviteDeBarbeiro } from "@/lib/barbearia/tipos";
import { dadosOuErro } from "@/lib/consulta";
import { mascararTelefone, momentoPorExtenso, sanitizarNome } from "@/lib/formato";
import { chaves } from "@/lib/query";
import { cn } from "@/lib/utils";

/**
 * Equipe: formulário de cadastro/edição, a lista de barbeiros ativos e o
 * acesso de cada um (0052).
 *
 * A lista vem do React Query e não de `props`: é a MESMA chave que a
 * Agenda e o Dashboard usam, então cadastrar um barbeiro aqui já conserta
 * o seletor das outras duas telas, e chegar aqui vindo delas não pede a
 * lista de novo. A página faz o prefetch no servidor — na primeira
 * pintura a tabela já está cheia.
 */
export function SecaoEquipe({
  disponivel,
  nomeDaBarbearia,
}: {
  /** Vai escrito na mensagem do convite. */
  nomeDaBarbearia: string;
  /** False quando a migração 0014 ainda não rodou. */
  disponivel: boolean;
}) {
  const clienteQuery = useQueryClient();
  const { avisar } = useToast();

  const { data: barbeiros = [] } = useQuery({
    queryKey: chaves.barbearia.barbeiros,
    queryFn: buscarBarbeiros,
    // Sem a migração 0014 não há o que buscar, e a tela já diz isso.
    enabled: disponivel,
  });

  const acessos = useQuery({
    queryKey: chaves.barbearia.acessos,
    queryFn: () => dadosOuErro(listarAcessos()),
    enabled: disponivel,
  });
  const convites = acessos.data?.convites ?? [];
  const convitesDeNovos = convites.filter((c) => !c.barbeiroId);

  const [convidando, setConvidando] = useState<{
    barbeiro: Barbeiro | null;
    convite?: ConviteDeBarbeiro;
  } | null>(null);
  const [cancelando, setCancelando] = useState<ConviteDeBarbeiro | null>(null);
  const [horarios, setHorarios] = useState<{ sessao: number; barbeiro: Barbeiro | null }>({
    sessao: 0,
    barbeiro: null,
  });
  // A mesma chave da Agenda. Só busca quando alguém abre os horários.
  const ajustes = useQuery({
    queryKey: chaves.agenda.configuracao,
    queryFn: buscarConfiguracao,
    enabled: horarios.barbeiro !== null,
  });

  const [idEdicao, setIdEdicao] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, setPendente] = useState(false);
  const [removendoId, setRemovendoId] = useState<string | null>(null);

  const editando = idEdicao !== null;

  function limpar() {
    setIdEdicao(null);
    setNome("");
    setTelefone("");
    setErro(null);
  }

  function comecarEdicao(b: Barbeiro) {
    setIdEdicao(b.id);
    setNome(sanitizarNome(b.nome));
    setTelefone(mascararTelefone(b.telefone));
    setErro(null);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!disponivel) return;

    setErro(null);
    setPendente(true);

    try {
      const resultado = await salvarBarbeiro({
        id: idEdicao ?? undefined,
        nome,
        telefone,
      });

      if (!resultado.ok) {
        setErro(resultado.erro);
        return;
      }

      avisar({
        tom: "sucesso",
        titulo: editando ? "Barbeiro atualizado" : "Barbeiro adicionado",
        descricao: editando
          ? `${nome.trim()} foi atualizado na equipe.`
          : `${nome.trim()} entrou na equipe.`,
      });
      limpar();
      // Invalidar basta: a lista desta tela, o seletor da Agenda e o
      // filtro do Dashboard leem todos desta chave. `router.refresh()`
      // saiu daqui — ele remontava a página inteira no servidor, sessão
      // e tudo, para atualizar uma tabela que o cache já sabia refazer.
      await clienteQuery.invalidateQueries({
        queryKey: chaves.barbearia.barbeiros,
      });
    } catch (causa) {
      console.error("[BARBOS] salvar barbeiro:", causa);
      setErro("Não consegui salvar. Tente de novo.");
    } finally {
      setPendente(false);
    }
  }

  async function remover(b: Barbeiro) {
    setErro(null);
    setRemovendoId(b.id);

    try {
      const resultado = await desativarBarbeiro(b.id);
      if (!resultado.ok) {
        setErro(resultado.erro);
        return;
      }
      if (idEdicao === b.id) limpar();
      avisar({
        tom: "sucesso",
        titulo: "Barbeiro removido",
        descricao: `${b.nome} saiu da equipe ativa.`,
      });
      // Invalidar basta: a lista desta tela, o seletor da Agenda e o
      // filtro do Dashboard leem todos desta chave. `router.refresh()`
      // saiu daqui — ele remontava a página inteira no servidor, sessão
      // e tudo, para atualizar uma tabela que o cache já sabia refazer.
      await clienteQuery.invalidateQueries({
        queryKey: chaves.barbearia.barbeiros,
      });
    } catch (causa) {
      console.error("[BARBOS] desativar barbeiro:", causa);
      setErro("Não consegui remover. Tente de novo.");
    } finally {
      setRemovendoId(null);
    }
  }

  if (!disponivel) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-6">
        <h2 className="font-semibold">Equipe ainda não ligada</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Rode a migração{" "}
          <code className="font-mono">0014_barbeiros.sql</code> no SQL Editor
          do Supabase para cadastrar barbeiros aqui.
        </p>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="equipe-titulo"
      className="flex flex-col gap-4 overflow-hidden rounded-lg border border-border bg-card"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 id="equipe-titulo" className="font-semibold">
            Barbeiros
          </h2>
          <p className="text-sm text-muted-foreground">
            Cada um tem a sua agenda. Com o convite, ele entra com a própria senha.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => setConvidando({ barbeiro: null })}
        >
          <MailPlus />
          Convidar barbeiro
        </Button>
      </header>

      <form
        onSubmit={salvar}
        className="grid gap-3 border-b border-border px-4 pb-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      >
        <Campo rotulo="Nome">
          <Input
            value={nome}
            onChange={(e) => setNome(sanitizarNome(e.target.value))}
            placeholder="Nome do barbeiro"
            maxLength={80}
            disabled={pendente}
            required
          />
        </Campo>

        <Campo rotulo="Telefone">
          <Input
            type="tel"
            inputMode="tel"
            value={telefone}
            onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
            placeholder="(11) 98765-4321"
            disabled={pendente}
            required
          />
        </Campo>

        <div className="flex gap-2">
          {editando ? (
            <Button
              type="button"
              variant="outline"
              onClick={limpar}
              disabled={pendente}
            >
              Cancelar
            </Button>
          ) : null}
          <Button type="submit" size="lg" disabled={pendente} className="flex-1 sm:flex-none">
            {pendente ? (
              <Loader2 className="animate-spin" />
            ) : (
              <UserPlus />
            )}
            {editando ? "Salvar" : "Adicionar"}
          </Button>
        </div>
      </form>

      {erro ? (
        <div className="px-4">
          <Alerta>{erro}</Alerta>
        </div>
      ) : null}

      {barbeiros.length === 0 ? (
        <div className="p-4">
          <EstadoVazio
            icone={UserPlus}
            titulo="Nenhum barbeiro ainda"
            descricao="Cadastre o primeiro acima — nome e telefone bastam."
          />
        </div>
      ) : (
        <ul aria-label="Barbeiros da equipe">
          {barbeiros.map((b) => {
            const convite = convites.find((c) => c.barbeiroId === b.id);
            const conta = acessos.data?.emails[b.id];
            return (
              <li
                key={b.id}
                className={cn(
                  "flex flex-col gap-3 border-t border-border px-4 py-3 first:border-t-0",
                  idEdicao === b.id && "bg-secondary/40",
                )}
              >
                <div className="flex items-center gap-2">
                  <Avatar nome={b.nome} foto={b.foto} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium break-words">{b.nome}</p>
                    <p data-numero className="text-sm text-muted-foreground">
                      {b.telefone}
                    </p>
                  </div>
                  <div className="flex shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Horários e folgas de ${b.nome}`}
                      title="Horários e folgas"
                      onClick={() =>
                        setHorarios((h) => ({ sessao: h.sessao + 1, barbeiro: b }))
                      }
                    >
                      <CalendarClock />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Editar ${b.nome}`}
                      title="Editar"
                      disabled={pendente || removendoId !== null}
                      onClick={() => comecarEdicao(b)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover ${b.nome}`}
                      title="Remover"
                      disabled={pendente || removendoId !== null}
                      onClick={() => remover(b)}
                    >
                      {removendoId === b.id ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <Trash2 />
                      )}
                    </Button>
                  </div>
                </div>

                {/* Sem a resposta não se afirma nada: "Sem acesso" errado
                    levaria a convidar quem já tem conta. */}
                {acessos.data ? (
                  <LinhaDeAcesso
                    conta={conta}
                    convite={convite}
                    barbearia={nomeDaBarbearia}
                    aoConvidar={() => setConvidando({ barbeiro: b })}
                    aoAbrir={(c) => setConvidando({ barbeiro: b, convite: c })}
                    aoCancelar={setCancelando}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {acessos.isError ? (
        <div className="px-4 pb-4">
          <Alerta
            titulo="Os acessos não carregaram"
            acao={
              <Button
                variant="outline"
                disabled={acessos.isRefetching}
                onClick={() => acessos.refetch()}
              >
                <RefreshCw className={acessos.isRefetching ? "animate-spin" : undefined} />
                Tentar de novo
              </Button>
            }
          >
            {acessos.error.message}
          </Alerta>
        </div>
      ) : null}

      {convitesDeNovos.length > 0 ? (
        <section aria-labelledby="convites-de-novos" className="border-t border-border">
          <h3 id="convites-de-novos" className="px-4 pt-3 text-sm font-semibold">
            Convidados que ainda não estão na equipe
          </h3>
          <ul>
            {convitesDeNovos.map((c) => (
              <li
                key={c.id}
                className="flex flex-col gap-3 border-b border-border px-4 py-3 last:border-b-0"
              >
                <p className="font-medium break-all">{c.email}</p>
                <LinhaDeAcesso
                  convite={c}
                  barbearia={nomeDaBarbearia}
                  aoConvidar={() => setConvidando({ barbeiro: null })}
                  aoAbrir={(convite) => setConvidando({ barbeiro: null, convite })}
                  aoCancelar={setCancelando}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {convidando ? (
        <DialogoConvite
          barbearia={nomeDaBarbearia}
          barbeiro={convidando.barbeiro}
          aberto={convidando.convite}
          aoFechar={() => setConvidando(null)}
        />
      ) : null}
      {cancelando ? (
        <ConfirmarCancelamentoDoConvite
          convite={cancelando}
          aoFechar={() => setCancelando(null)}
        />
      ) : null}
      {horarios.barbeiro && ajustes.data ? (
        <DialogoHorariosBarbeiro
          aberto
          sessao={horarios.sessao}
          aoMudarAberto={(v) => {
            if (!v) setHorarios((h) => ({ ...h, barbeiro: null }));
          }}
          barbeiro={horarios.barbeiro}
          proprio={false}
          casa={ajustes.data.configuracao}
          horario={ajustes.data.horarios.find(
            (h) => h.barbeiroId === horarios.barbeiro?.id,
          )}
          bloqueios={ajustes.data.bloqueios}
        />
      ) : horarios.barbeiro && ajustes.isError ? (
        <div className="px-4 pb-4">
          <Alerta>Não consegui carregar os horários. Recarregue a página.</Alerta>
        </div>
      ) : null}
    </section>
  );
}

/** A situação do acesso e o que dá para fazer com ela (0052). */
function LinhaDeAcesso({
  conta,
  convite,
  barbearia,
  aoConvidar,
  aoAbrir,
  aoCancelar,
}: {
  /** E-mail da conta vinculada. Presente = acesso ativo. */
  conta?: string;
  convite?: ConviteDeBarbeiro;
  barbearia: string;
  aoConvidar: () => void;
  /** Abre a mensagem para copiar à mão. */
  aoAbrir: (convite: ConviteDeBarbeiro) => void;
  aoCancelar: (convite: ConviteDeBarbeiro) => void;
}) {
  if (conta) {
    return (
      <p className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge className="h-6 bg-confirmado-fundo text-confirmado">
          <Check aria-hidden="true" />
          Acesso ativo
        </Badge>
        <span className="min-w-0 break-all">{conta}</span>
      </p>
    );
  }
  if (convite?.situacao === "pendente") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex min-w-0 flex-1 basis-60 flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge className="h-6 bg-agendado-fundo text-agendado">
            <Clock aria-hidden="true" />
            Convite pendente
          </Badge>
          <span className="min-w-0">
            {convite.barbeiroId ? <span className="break-all">{convite.email} · </span> : null}
            até <span data-numero>{momentoPorExtenso(convite.expiraEm)}</span>
          </span>
        </p>
        <BotaoCopiarMensagem
          convite={convite}
          barbearia={barbearia}
          aoFalhar={() => aoAbrir(convite)}
        />
        <Button
          type="button"
          variant="ghost"
          aria-label={`Cancelar o convite de ${convite.email}`}
          onClick={() => aoCancelar(convite)}
        >
          <X />
          Cancelar
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Badge variant="secondary" className="h-6">
        {convite
          ? convite.situacao === "expirado"
            ? "Convite expirado"
            : "Convite cancelado"
          : "Sem acesso"}
      </Badge>
      <Button type="button" variant="outline" onClick={aoConvidar}>
        <MailPlus />
        {convite ? "Gerar novo convite" : "Convidar para acessar"}
      </Button>
    </div>
  );
}
