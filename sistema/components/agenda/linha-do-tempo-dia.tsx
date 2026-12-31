"use client";

import { useMemo, useRef, useEffect, useState } from "react";
import { GripVertical } from "lucide-react";

import {
  encaixarInicioNoExpediente,
  intervalosDoDia,
  lacunasDoDia,
  passoDaAgenda,
} from "@/lib/agenda/horarios";
import {
  CLASSES_SERVICO,
  type Agendamento,
  type ConfiguracaoAgenda,
  type Servico,
} from "@/lib/agenda/tipos";
import { cn } from "@/lib/utils";

/** Altura de uma hora na linha do tempo — define a escala dos blocos. */
const PX_POR_HORA = 56;

function minutosDe(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

function hhmmDe(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "Qui, 3 Set" — cabeçalho curto da coluna da direita. */
function cabecalhoDia(data: string): string {
  const d = new Date(`${data}T12:00:00`);
  const semana = d
    .toLocaleDateString("pt-BR", { weekday: "short" })
    .replace(".", "");
  const mes = d
    .toLocaleDateString("pt-BR", { month: "short" })
    .replace(".", "");
  const semanaCap = semana.charAt(0).toUpperCase() + semana.slice(1);
  const mesCap = mes.charAt(0).toUpperCase() + mes.slice(1);
  return `${semanaCap}, ${d.getDate()} ${mesCap}`;
}

/**
 * Coluna da direita do modal de novo agendamento.
 *
 * Mostra o dia escolhido em escala horária: horários já marcados e o bloco
 * âmbar do horário que está sendo criado.
 *
 * Três jeitos de escolher a hora, e os três encaixam de 15 em 15:
 * tocar na faixa, arrastar o bloco, ou setas com o bloco em foco. O arraste
 * é o que responde à pergunta "cabe antes do próximo?" sem contar horário na
 * cabeça — o bloco esbarra visualmente nos vizinhos enquanto sobe e desce.
 */
export function LinhaDoTempoDia({
  data,
  horario,
  duracaoMin,
  agendamentos,
  configuracao,
  servico,
  aoEscolherHorario,
}: {
  data: string;
  /** HH:MM do início selecionado. Vazio = sem bloco novo. */
  horario: string;
  duracaoMin: number;
  agendamentos: Agendamento[];
  configuracao: ConfiguracaoAgenda;
  servico?: Servico;
  aoEscolherHorario: (horario: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [arrastando, setArrastando] = useState(false);
  // Ref além do estado: o `pointermove` dispara mais rápido que o React
  // re-renderiza, e ler o estado ali pegaria o valor do quadro anterior.
  const arrastandoRef = useRef(false);
  const partidaRef = useRef<{ y: number; minuto: number } | null>(null);

  /**
   * Encaixe do horário, em minutos — a grade escolhida pela barbearia.
   *
   * O mesmo para o toque na faixa, para o arraste e para as setas: se o
   * arraste fosse mais fino, o bloco pararia em 16:07 e o clique em 16:00, e
   * o dedo passaria a dar um resultado diferente do outro dedo.
   */
  const passoMin = passoDaAgenda(configuracao);

  const faixas = useMemo(
    () => intervalosDoDia(configuracao),
    [configuracao],
  );
  const lacunas = useMemo(
    () => lacunasDoDia(configuracao),
    [configuracao],
  );

  const abreMin = minutosDe(faixas[0]?.abre ?? configuracao.abre);
  const fechaMin = minutosDe(
    faixas[faixas.length - 1]?.fecha ?? configuracao.fecha,
  );
  const totalMin = Math.max(fechaMin - abreMin, 60);
  const altura = (totalMin / 60) * PX_POR_HORA;

  const horas = useMemo(() => {
    const lista: number[] = [];
    for (let m = abreMin; m < fechaMin; m += 60) lista.push(m);
    return lista;
  }, [abreMin, fechaMin]);

  const doDia = useMemo(
    () =>
      agendamentos.filter(
        (a) => a.data === data && a.estado !== "cancelado",
      ),
    [agendamentos, data],
  );

  const selecao = useMemo(() => {
    if (!horario || !/^\d{2}:\d{2}$/.test(horario)) return null;
    const inicio = minutosDe(horario);
    const fim = inicio + Math.max(duracaoMin, 15);
    return { inicio, fim };
  }, [horario, duracaoMin]);

  // Centraliza o bloco selecionado (ou a abertura) ao mudar data/horário.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Durante o arraste, não: o horário muda a cada pixel, e recentralizar a
    // cada mudança faria a faixa fugir debaixo do dedo que está arrastando.
    if (arrastandoRef.current) return;
    // No celular este elemento nao rola (ver a classe la embaixo): a faixa
    // inteira esta visivel e quem rola e o corpo do modal. Centralizar aqui
    // seria no-op silencioso — sair antes deixa isso dito.
    if (el.scrollHeight <= el.clientHeight) return;

    const alvo = selecao ? selecao.inicio : abreMin;
    const top = ((alvo - abreMin) / 60) * PX_POR_HORA - el.clientHeight / 3;
    el.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [data, selecao, abreMin]);

  /** Último início possível no dia (último turno). */
  const ultimoInicio = useMemo(() => {
    const dur = Math.max(duracaoMin, 15);
    let max = abreMin;
    for (const f of faixas) {
      max = Math.max(max, minutosDe(f.fecha) - dur);
    }
    return Math.max(max, abreMin);
  }, [faixas, duracaoMin, abreMin]);

  /**
   * Encaixa, limita ao expediente (sem cair no intervalo entre turnos) e
   * avisa o formulário.
   *
   * O `if` de igualdade não é economia à toa: durante o arraste isto roda a
   * cada pixel, e sem ele cada pixel viraria um render do modal inteiro —
   * inclusive da checagem de conflito.
   */
  function definirInicio(minutosBrutos: number) {
    const novo = encaixarInicioNoExpediente(
      minutosBrutos,
      Math.max(duracaoMin, 15),
      configuracao,
      passoMin,
    );
    if (!novo) return;
    if (novo !== horario) aoEscolherHorario(novo);
  }

  function cliqueNaFaixa(evento: React.MouseEvent<HTMLDivElement>) {
    const ret = evento.currentTarget.getBoundingClientRect();
    definirInicio(abreMin + ((evento.clientY - ret.top) / PX_POR_HORA) * 60);
  }

  // ---- arraste do bloco ----
  // Pointer Events, e não mouse + touch separados: um caminho só para dedo,
  // caneta e mouse. `setPointerCapture` mantém o arraste vivo quando o
  // ponteiro sai do bloco, que é o normal ao puxar rápido.

  function aoPressionar(evento: React.PointerEvent<HTMLDivElement>) {
    if (!selecao) return;
    if (evento.pointerType === "mouse" && evento.button !== 0) return;

    // Sem isto o toque no bloco também contaria como toque na faixa.
    evento.stopPropagation();
    evento.currentTarget.setPointerCapture(evento.pointerId);

    arrastandoRef.current = true;
    partidaRef.current = { y: evento.clientY, minuto: selecao.inicio };
    setArrastando(true);
  }

  function aoMover(evento: React.PointerEvent<HTMLDivElement>) {
    const partida = partidaRef.current;
    if (!arrastandoRef.current || !partida) return;

    const deltaMin = ((evento.clientY - partida.y) / PX_POR_HORA) * 60;
    definirInicio(partida.minuto + deltaMin);
  }

  function aoSoltar(evento: React.PointerEvent<HTMLDivElement>) {
    if (!arrastandoRef.current) return;
    arrastandoRef.current = false;
    partidaRef.current = null;
    setArrastando(false);
    evento.currentTarget.releasePointerCapture?.(evento.pointerId);
  }

  /**
   * Seta move o bloco; Shift move de hora em hora.
   *
   * Arrastar não pode ser o único jeito: quem usa teclado ficaria sem
   * escolher horário nenhum. Para cima = mais cedo, seguindo o que o olho vê
   * na faixa — e não a convenção de slider, em que subir aumenta o valor.
   */
  function aoTeclar(evento: React.KeyboardEvent<HTMLDivElement>) {
    if (!selecao) return;
    const passo = evento.shiftKey ? 60 : passoMin;

    if (evento.key === "ArrowUp") {
      evento.preventDefault();
      definirInicio(selecao.inicio - passo);
    } else if (evento.key === "ArrowDown") {
      evento.preventDefault();
      definirInicio(selecao.inicio + passo);
    } else if (evento.key === "Home") {
      evento.preventDefault();
      definirInicio(abreMin);
    } else if (evento.key === "End") {
      evento.preventDefault();
      definirInicio(ultimoInicio);
    }
  }

  return (
    <aside
      className="flex flex-col border-border bg-card/40 lg:h-full lg:min-h-0 lg:border-l"
      aria-label={`Horários de ${cabecalhoDia(data)}`}
    >
      <header className="shrink-0 border-b border-border px-4 py-3">
        <p className="text-sm font-semibold">{cabecalhoDia(data)}</p>
        <p className="text-xs text-muted-foreground">
          Toque na faixa ou arraste o bloco
        </p>
      </header>

      {/* No celular NAO rola: a faixa inteira (10h x 56px = 560px) fica
          visivel dentro da rolagem do modal. De `lg` pra cima ela e uma
          coluna de altura fixa e volta a rolar por dentro. */}
      <div
        ref={scrollRef}
        className="flex-1 px-3 py-2 lg:min-h-0 lg:overflow-y-auto"
      >
        <div
          role="presentation"
          className="relative cursor-pointer select-none"
          style={{ height: altura }}
          onClick={cliqueNaFaixa}
        >
          {/* Grade horária */}
          {horas.map((m) => {
            const top = ((m - abreMin) / 60) * PX_POR_HORA;
            return (
              <div
                key={m}
                className="pointer-events-none absolute right-0 left-0"
                style={{ top }}
              >
                <div className="flex items-start gap-2">
                  <span
                    data-numero
                    className="-mt-2 w-10 shrink-0 text-right text-xs text-muted-foreground"
                  >
                    {hhmmDe(m)}
                  </span>
                  <div className="relative min-h-[56px] flex-1 border-t border-border">
                    {/* Meia hora pontilhada */}
                    <div
                      className="absolute right-0 left-0 border-t border-dashed border-border/70"
                      style={{ top: PX_POR_HORA / 2 }}
                    />
                  </div>
                </div>
              </div>
            );
          })}

          {/* Intervalo entre turnos — não agenda */}
          {lacunas.map((lacuna) => {
            const inicio = minutosDe(lacuna.abre);
            const fim = minutosDe(lacuna.fecha);
            const top = ((inicio - abreMin) / 60) * PX_POR_HORA;
            const h = Math.max(((fim - inicio) / 60) * PX_POR_HORA, 28);
            return (
              <div
                key={`${lacuna.abre}-${lacuna.fecha}`}
                className="pointer-events-none absolute right-1 left-12 flex items-center justify-center overflow-hidden rounded-md border border-dashed border-border bg-muted/70 px-2"
                style={{ top, height: h }}
                title={`Intervalo ${lacuna.abre}–${lacuna.fecha} — sem atendimento`}
              >
                <p className="text-center text-[11px] font-medium text-muted-foreground">
                  Intervalo
                  <span className="mt-0.5 block tabular-nums">
                    {lacuna.abre}–{lacuna.fecha}
                  </span>
                </p>
              </div>
            );
          })}

          {/* Agendamentos já existentes */}
          {doDia.map((a) => {
            // Recortado na faixa: a folga do barbeiro ocupa as 24 horas.
            const inicio = Math.max(minutosDe(a.horario), abreMin);
            const fim = Math.min(
              minutosDe(a.horario) + a.servico.duracaoMin,
              abreMin + totalMin,
            );
            if (fim <= inicio) return null;
            const top = ((inicio - abreMin) / 60) * PX_POR_HORA;
            const h = Math.max(
              ((fim - inicio) / 60) * PX_POR_HORA,
              22,
            );
            const c = CLASSES_SERVICO[a.servico.cor];

            return (
              <div
                key={a.id}
                className={cn(
                  "pointer-events-none absolute right-1 left-12 overflow-hidden rounded-md border border-l-[3px] px-2 py-1",
                  c.fundo,
                  c.borda,
                  c.texto,
                )}
                style={{ top, height: h }}
                title={`${a.horario} · ${a.clienteNome}`}
              >
                <p className="truncate text-xs font-semibold">
                  {a.duracaoMin < 24 * 60 ? (
                    <>
                      <span data-numero>{a.horario}</span>
                      {" · "}
                    </>
                  ) : null}
                  {a.clienteNome}
                </p>
                <p className="truncate text-[11px] opacity-80">
                  {a.servico.nome}
                </p>
              </div>
            );
          })}

          {/* Bloco do novo agendamento */}
          {selecao ? (
            <div
              role="slider"
              tabIndex={0}
              aria-label="Horário do atendimento"
              aria-orientation="vertical"
              aria-valuemin={abreMin}
              aria-valuemax={ultimoInicio}
              aria-valuenow={selecao.inicio}
              // O leitor de tela anuncia a hora, não o minuto desde a meia-
              // noite: "980" não é horário nenhum.
              aria-valuetext={`${hhmmDe(selecao.inicio)} às ${hhmmDe(selecao.fim)}`}
              onPointerDown={aoPressionar}
              onPointerMove={aoMover}
              onPointerUp={aoSoltar}
              onPointerCancel={aoSoltar}
              onKeyDown={aoTeclar}
              // Clique no bloco não é clique na faixa: sem isto, soltar o
              // arraste jogaria o bloco de volta pra posição do ponteiro.
              onClick={(evento) => evento.stopPropagation()}
              className={cn(
                "absolute right-1 left-12 flex touch-none items-start gap-1 overflow-hidden rounded-md border border-primary bg-primary/20 px-2 py-1 text-foreground",
                "cursor-grab active:cursor-grabbing",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                arrastando
                  ? "shadow-lg ring-2 ring-primary"
                  : "shadow-sm ring-1 ring-primary/40",
              )}
              style={{
                top: ((selecao.inicio - abreMin) / 60) * PX_POR_HORA,
                height: Math.max(
                  ((selecao.fim - selecao.inicio) / 60) * PX_POR_HORA,
                  28,
                ),
              }}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">
                  <span data-numero>
                    {hhmmDe(selecao.inicio)} – {hhmmDe(selecao.fim)}
                  </span>
                </p>
                {servico ? (
                  <p className="truncate text-[11px] text-muted-foreground">
                    {servico.nome}
                  </p>
                ) : null}
              </div>

              {/* Uma alça de mover, e não duas bolinhas em cantos opostos:
                  canto oposto é o desenho de redimensionar, e aqui a duração
                  vem do serviço — ela não se estica na mão. */}
              <GripVertical
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-primary"
              />
            </div>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
