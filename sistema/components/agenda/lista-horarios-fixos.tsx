"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Repeat, Unlink } from "lucide-react";

import {
  listarFixosDaAgenda,
  soltarHorarioFixo,
} from "@/app/(sistema)/agenda/acoes";
import { Alerta } from "@/components/ui/alerta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { useToast } from "@/components/ui/toast";
import {
  diaEMes,
  motivoPorExtenso,
  quandoRepete,
  type HorarioFixo,
} from "@/lib/agenda/horario-fixo";
import { dadosOuErro } from "@/lib/consulta";
import { dataISO, hojeNaBarbearia } from "@/lib/formato";
import { chaves } from "@/lib/query";

/** Amanhã, no calendário: o dia de hoje não é mexido ao soltar pela lista. */
function amanha(): string {
  const [a, m, d] = hojeNaBarbearia().split("-").map(Number);
  return dataISO(new Date(a, m - 1, d + 1));
}

/**
 * Todos os horários fixos da barbearia: quem, quando, e o que ficou de fora.
 *
 * É onde aparece o que ninguém veria na agenda: a data pulada e a regra
 * parada porque o barbeiro ou o serviço foi desativado.
 */
export function ListaHorariosFixos() {
  const clienteQuery = useQueryClient();
  const { avisar } = useToast();
  // Soltar pede um segundo toque, na própria linha.
  const [confirmando, setConfirmando] = useState<string | null>(null);

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: chaves.agenda.fixos,
    queryFn: () => dadosOuErro(listarFixosDaAgenda()),
    staleTime: 0,
  });

  const soltar = useMutation({
    mutationFn: (f: HorarioFixo) => soltarHorarioFixo(f.id, amanha()),
    onSuccess: (resultado, f) => {
      setConfirmando(null);
      clienteQuery.invalidateQueries({ queryKey: chaves.agenda.todas });
      avisar(
        resultado.ok
          ? {
              tom: "sucesso",
              titulo: "Horário solto",
              descricao: `${f.cliente} · ${f.horario}. ${resultado.aviso ?? ""}`,
            }
          : { tom: "erro", titulo: "Não consegui soltar", descricao: resultado.erro },
      );
    },
    onError: (causa) => {
      console.error("[BARBOS] soltar horário fixo:", causa);
      avisar({
        tom: "erro",
        titulo: "Não consegui soltar",
        descricao: "Não consegui falar com o servidor. Recarregue a página e tente de novo.",
      });
    },
  });

  if (isPending) {
    return (
      <div role="status" aria-label="Carregando os horários fixos" className="flex flex-col gap-3">
        <Esqueleto className="h-24 rounded-lg" />
        <Esqueleto className="h-24 rounded-lg" />
      </div>
    );
  }

  if (isError) {
    return (
      <Alerta
        tom="erro"
        acao={
          <Button type="button" variant="outline" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        }
      >
        {error.message}
      </Alerta>
    );
  }

  if (data.length === 0) {
    return (
      <EstadoVazio
        icone={Repeat}
        titulo="Nenhum horário fixo"
        descricao="Ao marcar ou editar um agendamento, marque “Fixar este horário”. Ele aparece aqui."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {data.map((f) => (
        <li key={f.id} className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{f.cliente}</p>
              {f.pausado ? <Badge variant="destructive">Precisa de atenção</Badge> : null}
            </div>
            <p>
              {quandoRepete(f.inicio, f.intervaloSemanas)} às{" "}
              <span data-numero>{f.horario}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              {f.servico}, com {f.barbeiro}
              {f.proxima ? (
                <>
                  {" · próxima em "}
                  <time dateTime={f.proxima}>{diaEMes(f.proxima)}</time>
                </>
              ) : (
                " · nenhuma data marcada"
              )}
            </p>
          </div>

          {f.pausado ? (
            <Alerta tom="aviso">
              O barbeiro ou o serviço está desativado, então não entram datas
              novas. Reative, ou solte o horário.
            </Alerta>
          ) : null}

          {f.pulos.length > 0 ? (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                {f.pulos.length === 1
                  ? "1 data de fora"
                  : `${f.pulos.length} datas de fora`}
              </summary>
              <ul className="flex flex-col gap-1 pb-1 text-sm text-muted-foreground">
                {f.pulos.map((p) => (
                  <li key={p.data}>
                    <time dateTime={p.data}>{diaEMes(p.data)}</time>: {motivoPorExtenso(p)}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {confirmando === f.id ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm">
                As datas a partir de amanhã ficam livres. Hoje e o histórico
                continuam.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={soltar.isPending}
                  onClick={() => soltar.mutate(f)}
                >
                  {soltar.isPending ? <Loader2 className="animate-spin" /> : <Unlink />}
                  Soltar mesmo
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={soltar.isPending}
                  onClick={() => setConfirmando(null)}
                >
                  Manter fixo
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="sm:self-start"
              aria-label={`Soltar o horário de ${f.cliente}, ${f.horario}`}
              onClick={() => setConfirmando(f.id)}
            >
              <Unlink />
              Soltar horário
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
