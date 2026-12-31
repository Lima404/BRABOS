"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarOff, Loader2, Plus, Repeat, X } from "lucide-react";

import type { Resultado } from "@/app/(sistema)/agenda/acoes";
import {
  criarBloqueio,
  excluirBloqueio,
  salvarHorarioDoBarbeiro,
} from "@/app/(sistema)/agenda/acoes-barbeiro";
import { EscolhaDeDias, ParTurno } from "@/components/agenda/campos-de-horario";
import { ListaHorariosFixos } from "@/components/agenda/lista-horarios-fixos";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo, Opcao } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { InputDeTempo } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import {
  Select,
  SelectConteudo,
  SelectGatilho,
  SelectItem,
  SelectValor,
} from "@/components/ui/select";
import {
  NOME_DO_BLOQUEIO,
  TIPOS_DE_BLOQUEIO,
  bloqueioPorExtenso,
  configuracaoDoBarbeiro,
  periodoDoBloqueio,
  type BloqueioDoBarbeiro,
  type HorarioDoBarbeiro,
  type TipoDeBloqueio,
} from "@/lib/agenda/barbeiro";
import { intervalosDoDia } from "@/lib/agenda/horarios";
import type { ConfiguracaoAgenda } from "@/lib/agenda/tipos";
import { hojeNaBarbearia } from "@/lib/formato";
import { chaves } from "@/lib/query";

type Props = {
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
  barbeiro: { id: string; nome: string };
  /** Quem abriu é o próprio barbeiro? Muda só o texto. */
  proprio: boolean;
  /** O horário da barbearia: o do barbeiro fica dentro dele. */
  casa: ConfiguracaoAgenda;
  horario?: HorarioDoBarbeiro;
  bloqueios: BloqueioDoBarbeiro[];
};

/**
 * Os horários de UM barbeiro (0052): dias e horas, folgas, férias, pausas e
 * os horários fixos. O mesmo modal para o barbeiro (na engrenagem da
 * Agenda) e para a dona (na linha dele, em Barbearia).
 *
 * `sessao` muda a cada abertura e remonta com o que está no banco.
 */
export function DialogoHorariosBarbeiro({ sessao, ...props }: Props & { sessao: number }) {
  return <Conteudo key={sessao} {...props} />;
}

function Conteudo({
  aberto,
  aoMudarAberto,
  barbeiro,
  proprio,
  casa,
  horario,
  bloqueios,
}: Props) {
  const clienteQuery = useQueryClient();
  const [etapa, setEtapa] = useState<"horario" | "bloqueios" | "fixos">("horario");
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // ---- horário ----
  const [segueACasa, setSegueACasa] = useState(!horario);
  const inicial = horario ?? casa;
  const [dias, setDias] = useState(inicial.diasAtendimento);
  const [porTurno, setPorTurno] = useState(inicial.porTurno);
  const [abre, setAbre] = useState(inicial.abre);
  const [fecha, setFecha] = useState(inicial.fecha);
  const [manha, setManha] = useState(inicial.manha);
  const [tarde, setTarde] = useState(inicial.tarde);

  // ---- bloqueio novo ----
  const hoje = hojeNaBarbearia();
  const [tipo, setTipo] = useState<TipoDeBloqueio>("folga");
  const [inicio, setInicio] = useState(hoje);
  const [fim, setFim] = useState(hoje);
  const [horaInicio, setHoraInicio] = useState("12:00");
  const [horaFim, setHoraFim] = useState("13:00");
  const [diaTodo, setDiaTodo] = useState(true);

  const proximos = bloqueios.filter((b) => b.barbeiroId === barbeiro.id && b.fim >= hoje);
  const rascunho = { diasAtendimento: dias, porTurno, abre, fecha, manha, tarde };
  const efetiva = configuracaoDoBarbeiro(casa, segueACasa ? null : rascunho);
  const semHorario =
    intervalosDoDia(efetiva).length === 0 || efetiva.diasAtendimento.length === 0;

  function aoEscrever(r: Resultado, depois?: () => void) {
    setAviso(r.ok ? (r.aviso ?? null) : null);
    setErro(r.ok ? null : r.erro);
    if (!r.ok) return;
    clienteQuery.invalidateQueries({ queryKey: chaves.agenda.todas });
    depois?.();
  }
  const semRede = (causa: unknown) => {
    console.error("[BARBOS] a ação não completou:", causa);
    setErro("Não consegui falar com o servidor. Recarregue a página e tente de novo.");
  };

  const gravar = useMutation({
    mutationFn: () => salvarHorarioDoBarbeiro(barbeiro.id, segueACasa ? null : rascunho),
    onSuccess: (r) => aoEscrever(r, () => aoMudarAberto(false)),
    onError: semRede,
  });
  const bloquear = useMutation({
    mutationFn: () =>
      criarBloqueio({
        barbeiroId: barbeiro.id,
        tipo,
        inicio,
        fim,
        horaInicio: diaTodo ? null : horaInicio,
        horaFim: diaTodo ? null : horaFim,
      }),
    onSuccess: (r) => aoEscrever(r),
    onError: semRede,
  });
  const liberar = useMutation({
    mutationFn: excluirBloqueio,
    onSuccess: (r) => aoEscrever(r),
    onError: semRede,
  });

  function irPara(nova: typeof etapa) {
    setErro(null);
    setAviso(null);
    setEtapa(nova);
  }

  if (etapa === "fixos") {
    return (
      <Modal
        aberto={aberto}
        aoMudarAberto={aoMudarAberto}
        tamanho="grande"
        aoVoltar={() => irPara("horario")}
        titulo="Horários fixos"
        descricao="Quem tem horário reservado, e as datas que ficaram de fora."
      >
        <ListaHorariosFixos />
      </Modal>
    );
  }

  if (etapa === "bloqueios") {
    const ocupado = bloquear.isPending || liberar.isPending;
    return (
      <Modal
        aberto={aberto}
        aoMudarAberto={aoMudarAberto}
        tamanho="grande"
        aoVoltar={() => irPara("horario")}
        titulo="Folgas e bloqueios"
        descricao={proprio ? "Quando você não atende." : `Quando ${barbeiro.nome} não atende.`}
        rodape={
          <Button type="button" variant="outline" onClick={() => irPara("horario")}>
            Voltar
          </Button>
        }
      >
        <div className="flex flex-col gap-6">
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              bloquear.mutate();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo rotulo="Motivo">
                <Select
                  value={tipo}
                  onValueChange={(v) => {
                    setTipo(v as TipoDeBloqueio);
                    setDiaTodo(v !== "bloqueio");
                  }}
                >
                  <SelectGatilho>
                    <SelectValor />
                  </SelectGatilho>
                  <SelectConteudo>
                    {TIPOS_DE_BLOQUEIO.map((t) => (
                      <SelectItem key={t} value={t}>
                        {NOME_DO_BLOQUEIO[t]}
                      </SelectItem>
                    ))}
                  </SelectConteudo>
                </Select>
              </Campo>
              <Campo rotulo="Do dia">
                <InputData
                  valor={inicio}
                  minimo={hoje}
                  required
                  aoMudar={(v) => {
                    setInicio(v);
                    if (fim < v) setFim(v);
                  }}
                />
              </Campo>
              <Campo rotulo="Até o dia">
                <InputData valor={fim} minimo={inicio} required aoMudar={setFim} />
              </Campo>
            </div>

            <Opcao
              htmlFor="bloqueio-dia-todo"
              rotulo="O dia todo"
              controle={
                <Checkbox
                  id="bloqueio-dia-todo"
                  checked={diaTodo}
                  onCheckedChange={(v) => setDiaTodo(v === true)}
                />
              }
            />
            {diaTodo ? null : (
              <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
                <Campo rotulo="Das">
                  <InputDeTempo
                    type="time"
                    value={horaInicio}
                    onChange={(e) => setHoraInicio(e.target.value)}
                  />
                </Campo>
                <Campo rotulo="Às">
                  <InputDeTempo
                    type="time"
                    value={horaFim}
                    onChange={(e) => setHoraFim(e.target.value)}
                  />
                </Campo>
              </div>
            )}

            <p className="text-sm text-muted-foreground">
              O sistema recusa horário novo nesse período, inclusive pelo link de
              agendamento. Quem <strong>já estava marcado</strong> continua na agenda.
            </p>
            {aviso ? (
              <Alerta tom="aviso" titulo="Esse período não está vazio">
                {aviso}
              </Alerta>
            ) : null}
            {erro ? <Alerta>{erro}</Alerta> : null}
            <Button type="submit" size="lg" className="sm:self-start" disabled={ocupado}>
              {bloquear.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              Adicionar
            </Button>
          </form>

          <section className="flex flex-col gap-2 border-t border-border pt-5">
            <h3 className="text-sm font-semibold">Daqui pra frente</h3>
            {proximos.length === 0 ? (
              <p className="rounded-lg border border-border bg-secondary/40 px-3 py-3 text-sm text-muted-foreground">
                Nenhuma folga ou bloqueio marcado.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {proximos.map((b) => (
                  <li
                    key={b.id}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 py-1"
                  >
                    <CalendarOff
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 text-sm">
                      <span data-numero className="font-medium">
                        {periodoDoBloqueio(b)}
                      </span>
                      <span className="block text-muted-foreground">
                        {bloqueioPorExtenso(b)}
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={ocupado}
                      aria-label={`Liberar ${periodoDoBloqueio(b)}`}
                      onClick={() => liberar.mutate(b.id)}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      aberto={aberto}
      aoMudarAberto={aoMudarAberto}
      tamanho="grande"
      titulo={proprio ? "Meus horários" : `Horários de ${barbeiro.nome}`}
      descricao="Valem na agenda e no link de agendamento."
      rodape={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={gravar.isPending}
            onClick={() => aoMudarAberto(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={gravar.isPending}
            onClick={() => gravar.mutate()}
          >
            {gravar.isPending ? <Loader2 className="animate-spin" /> : null}
            Salvar horários
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => irPara("bloqueios")}>
            <CalendarOff />
            Folgas e bloqueios
            {proximos.length > 0 ? <span data-numero>({proximos.length})</span> : null}
          </Button>
          {/* A lista de fixos da dona é a da casa inteira, e já está em
              Configurar agenda. */}
          {proprio ? (
            <Button type="button" variant="outline" onClick={() => irPara("fixos")}>
              <Repeat />
              Horários fixos
            </Button>
          ) : null}
        </div>

        <Opcao
          htmlFor="horario-da-casa"
          rotulo="Seguir o horário da barbearia"
          ajuda="Desmarque para escolher outros dias e horas."
          controle={
            <Checkbox
              id="horario-da-casa"
              checked={segueACasa}
              onCheckedChange={(v) => setSegueACasa(v === true)}
            />
          }
        />

        {segueACasa ? null : (
          <>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3 text-sm leading-none font-semibold">
                Dias de atendimento
              </legend>
              <EscolhaDeDias dias={dias} aoMudar={setDias} />
            </fieldset>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3 text-sm leading-none font-semibold">
                Horário de atendimento
              </legend>
              <Opcao
                htmlFor="horario-por-turno"
                rotulo="Parar no meio do dia"
                ajuda="Manhã e tarde separadas, com intervalo entre as duas."
                controle={
                  <Checkbox
                    id="horario-por-turno"
                    checked={porTurno}
                    onCheckedChange={(v) => setPorTurno(v === true)}
                  />
                }
              />
              {porTurno ? (
                <div className="flex flex-col gap-4">
                  <ParTurno rotulo="Manhã" id="manha" valor={manha} aoMudar={setManha} />
                  <ParTurno rotulo="Tarde" id="tarde" valor={tarde} aoMudar={setTarde} />
                </div>
              ) : (
                <ParTurno
                  rotulo="Dia inteiro"
                  id="dia"
                  valor={{ abre, fecha }}
                  aoMudar={(v) => {
                    setAbre(v.abre);
                    setFecha(v.fecha);
                  }}
                />
              )}
            </fieldset>
          </>
        )}

        {semHorario ? (
          <Alerta tom="aviso" titulo="Não sobra horário nenhum">
            A barbearia está fechada nesses dias e horas. Escolha outros dentro do
            expediente dela.
          </Alerta>
        ) : (
          <p className="text-sm text-muted-foreground">
            Atende{" "}
            <span data-numero className="font-medium text-foreground">
              {intervalosDoDia(efetiva)
                .map((f) => `das ${f.abre} às ${f.fecha}`)
                .join(" e ")}
            </span>
            , sempre dentro do expediente da barbearia.
          </p>
        )}
        {erro ? <Alerta>{erro}</Alerta> : null}
      </div>
    </Modal>
  );
}
