"use client";

import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Repeat, Unlink } from "lucide-react";

import { conferirHorarioFixo } from "@/app/(sistema)/agenda/acoes";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo, Opcao } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGrupo, RadioItem } from "@/components/ui/radio";
import {
  Select,
  SelectConteudo,
  SelectGatilho,
  SelectItem,
  SelectValor,
} from "@/components/ui/select";
import {
  INTERVALOS_DO_FIXO,
  ROTULO_DO_INTERVALO,
  diaEMes,
  motivoPorExtenso,
  quandoRepete,
  type ConferenciaDoFixo,
  type IntervaloDoFixo,
} from "@/lib/agenda/horario-fixo";
import { dadosOuErro } from "@/lib/consulta";
import { chaves } from "@/lib/query";

/** Onde a alteração de um horário que já é fixo vale. */
export type AlcanceDoFixo = "este" | "proximos";

export type RascunhoDoFixo = {
  /** Fixar este horário (só quando ainda não é fixo). */
  fixar: boolean;
  intervalo: IntervaloDoFixo;
  alcance: AlcanceDoFixo;
};

/**
 * A conferência das datas, pedida ao banco a cada mudança de campo.
 *
 * Sem cache entre aberturas: outra pessoa pode ter marcado no meio. Isto é
 * aviso; quem decide na hora de gravar é o banco, pela mesma função.
 */
export function useConferenciaDoFixo(entrada: {
  ligada: boolean;
  barbeiroId: string;
  servicoId: string;
  data: string;
  horario: string;
  intervalo: IntervaloDoFixo;
  agendamentoId?: string;
}) {
  const { ligada, ...campos } = entrada;
  return useQuery<ConferenciaDoFixo>({
    queryKey: chaves.agenda.conferenciaDoFixo(JSON.stringify(campos)),
    queryFn: () => dadosOuErro(conferirHorarioFixo(campos)),
    enabled:
      ligada && Boolean(campos.barbeiroId && campos.servicoId && campos.data && campos.horario),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

/**
 * O horário fixo dentro do modal de agendamento (0051).
 *
 * Só existe na agenda da barbearia: fica no diálogo, e não no
 * `FormularioAgendamento`, que o link público também usa.
 *
 * Duas caras. Horário comum: a caixa "Fixar este horário". Horário já fixo:
 * onde a alteração vale (só este dia, ou este e os próximos) e o botão de
 * soltar.
 */
export function BlocoHorarioFixo({
  jaEhFixo,
  rascunho,
  aoMudar,
  data,
  horario,
  barbeiro,
  temTelefone,
  conferencia,
  soltando,
  desabilitado,
  aoSoltar,
}: {
  jaEhFixo: boolean;
  rascunho: RascunhoDoFixo;
  aoMudar: (rascunho: RascunhoDoFixo) => void;
  data: string;
  horario: string;
  /** Nome, para a frase de conferência. Vazio enquanto ninguém escolheu. */
  barbeiro: string;
  temTelefone: boolean;
  conferencia: ReturnType<typeof useConferenciaDoFixo>;
  soltando: boolean;
  desabilitado: boolean;
  aoSoltar: () => void;
}) {
  const id = useId();
  // Soltar libera meses de uma vez: dois toques, como excluir.
  const [confirmando, setConfirmando] = useState(false);
  const valeRegra = jaEhFixo ? rascunho.alcance === "proximos" : rascunho.fixar;

  return (
    <section
      aria-labelledby={`${id}-titulo`}
      className="flex flex-col gap-3 rounded-lg border border-border p-4"
    >
      <h3 id={`${id}-titulo`} className="flex items-center gap-2 text-sm font-semibold">
        <Repeat className="size-4 shrink-0" aria-hidden="true" />
        Horário fixo
      </h3>

      {jaEhFixo ? (
        <>
          <p className="text-base">Este horário já é fixo deste cliente.</p>
          <RadioGrupo
            aria-label="Onde a alteração vale"
            value={rascunho.alcance}
            onValueChange={(v) => aoMudar({ ...rascunho, alcance: v as AlcanceDoFixo })}
            disabled={desabilitado}
          >
            <Opcao
              htmlFor={`${id}-este`}
              rotulo="Salvar só este dia"
              ajuda="Os outros dias continuam como estão."
              controle={<RadioItem id={`${id}-este`} value="este" />}
            />
            <Opcao
              htmlFor={`${id}-proximos`}
              rotulo="Salvar este e os próximos"
              ajuda="O que você mudar aqui vale daqui em diante."
              controle={<RadioItem id={`${id}-proximos`} value="proximos" />}
            />
          </RadioGrupo>
        </>
      ) : (
        /* Checkbox e não chave: a escolha vale no "Salvar" (regra do
           projeto). */
        <Opcao
          htmlFor={`${id}-fixar`}
          rotulo="Fixar este horário"
          ajuda="O horário fica reservado para este cliente e se repete sozinho."
          controle={
            <Checkbox
              id={`${id}-fixar`}
              checked={rascunho.fixar}
              disabled={desabilitado}
              onCheckedChange={(v) => aoMudar({ ...rascunho, fixar: v === true })}
            />
          }
        />
      )}

      {valeRegra ? (
        <>
          <Campo id={`${id}-intervalo`} rotulo="Repetir">
            <Select
              value={String(rascunho.intervalo)}
              onValueChange={(v) =>
                aoMudar({ ...rascunho, intervalo: Number(v) as IntervaloDoFixo })
              }
              disabled={desabilitado}
            >
              <SelectGatilho>
                <SelectValor />
              </SelectGatilho>
              <SelectConteudo>
                {INTERVALOS_DO_FIXO.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {ROTULO_DO_INTERVALO[n]}
                  </SelectItem>
                ))}
              </SelectConteudo>
            </Select>
          </Campo>

          {data && horario ? (
            <p className="text-base">
              <strong className="font-semibold">
                {quandoRepete(data, rascunho.intervalo)} às{" "}
                <span data-numero>{horario}</span>
              </strong>
              {barbeiro ? `, com ${barbeiro}` : ""}, a partir de{" "}
              <span data-numero>{diaEMes(data)}</span>.
            </p>
          ) : null}

          {!temTelefone ? (
            <Alerta tom="aviso">
              Para fixar, informe o telefone do cliente lá em cima.
            </Alerta>
          ) : null}

          <Conferencia conferencia={conferencia} temBarbeiro={Boolean(barbeiro)} />
        </>
      ) : null}

      {jaEhFixo ? (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <p className="text-sm text-muted-foreground">
            Soltar libera os próximos dias. Este dia e os que já passaram ficam.
          </p>
          {confirmando ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="destructive"
                disabled={desabilitado || soltando}
                onClick={aoSoltar}
              >
                {soltando ? <Loader2 className="animate-spin" /> : <Unlink />}
                Soltar mesmo
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={soltando}
                onClick={() => setConfirmando(false)}
              >
                Manter fixo
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="sm:self-start"
              disabled={desabilitado}
              onClick={() => setConfirmando(true)}
            >
              <Unlink />
              Soltar horário
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** Quantas datas, e quais ficam de fora. Pular é decisão à vista. */
function Conferencia({
  conferencia: { data, isFetching, isError, error, refetch },
  temBarbeiro,
}: {
  conferencia: ReturnType<typeof useConferenciaDoFixo>;
  temBarbeiro: boolean;
}) {
  if (!temBarbeiro) {
    return (
      <p className="text-sm text-muted-foreground">
        Escolha o barbeiro para conferir as datas.
      </p>
    );
  }

  if (isFetching) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Conferindo as datas…
      </p>
    );
  }

  if (isError) {
    return (
      <Alerta
        tom="erro"
        acao={
          <Button type="button" variant="outline" onClick={() => refetch()}>
            Conferir de novo
          </Button>
        }
      >
        {error.message}
      </Alerta>
    );
  }

  if (!data) return null;

  if (!data.abre) {
    return (
      <Alerta tom="aviso" titulo="A barbearia não atende nesse horário">
        Escolha outro dia ou horário, ou ajuste em Configurar agenda.
      </Alerta>
    );
  }

  return (
    <>
      <p role="status" className="text-sm text-muted-foreground">
        <span data-numero>{data.datas}</span>{" "}
        {data.datas === 1 ? "data livre" : "datas livres"} nos próximos 4 meses.
        Depois disso, as novas entram sozinhas.
      </p>
      {data.pulos.length > 0 ? (
        <Alerta
          tom="aviso"
          titulo={
            data.pulos.length === 1
              ? "1 data vai ser pulada"
              : `${data.pulos.length} datas vão ser puladas`
          }
        >
          <ul className="flex flex-col gap-1">
            {data.pulos.slice(0, 5).map((p) => (
              <li key={p.data}>
                <time dateTime={p.data} className="font-semibold">
                  {diaEMes(p.data)}
                </time>
                : {motivoPorExtenso(p)}
              </li>
            ))}
            {data.pulos.length > 5 ? <li>e mais {data.pulos.length - 5}</li> : null}
          </ul>
        </Alerta>
      ) : null}
    </>
  );
}
