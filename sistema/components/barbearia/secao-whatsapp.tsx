"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save, Send } from "lucide-react";

import {
  lerAvisosNoWhatsApp,
  salvarAvisosNoWhatsApp,
  testarWhatsApp,
  type AvisosNoWhatsApp,
} from "@/app/(sistema)/barbearia/acoes-whatsapp";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo, Opcao } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { dadosOuErro } from "@/lib/consulta";
import { digitosDoTelefone, mascararTelefone, momentoPorExtenso } from "@/lib/formato";
import { chaves } from "@/lib/query";

const SITUACAO = {
  enviando: "sem confirmação de envio.",
  aceita: "enviada, ainda sem confirmação de entrega.",
  entregue: "entregue.",
  lida: "lida.",
};

/** Aviso no WhatsApp da barbearia (0054). Some enquanto o BARBOS não o tiver. */
export function SecaoWhatsApp({ telefoneDaConta }: { telefoneDaConta?: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: chaves.barbearia.whatsapp,
    queryFn: () => dadosOuErro(lerAvisosNoWhatsApp()),
  });

  if (error && !data) {
    return (
      <Alerta titulo="Aviso no WhatsApp">
        <div className="flex flex-col items-start gap-2">
          {error.message}
          <Button type="button" variant="outline" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        </div>
      </Alerta>
    );
  }
  if (!data) return null;
  return <Formulario avisos={data} telefoneDaConta={telefoneDaConta} />;
}

function Formulario({
  avisos,
  telefoneDaConta,
}: {
  avisos: AvisosNoWhatsApp;
  telefoneDaConta?: string;
}) {
  const clienteQuery = useQueryClient();
  const { avisar } = useToast();
  const [telefone, setTelefone] = useState(
    mascararTelefone(avisos.telefone || telefoneDaConta || ""),
  );
  const [agendamentos, setAgendamentos] = useState(avisos.agendamentos);
  const [atualizacoes, setAtualizacoes] = useState(avisos.atualizacoes);
  const [ocupado, setOcupado] = useState<"salvar" | "testar" | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const salvo = avisos.telefone !== "";
  const mudou =
    digitosDoTelefone(telefone) !== avisos.telefone ||
    agendamentos !== avisos.agendamentos ||
    atualizacoes !== avisos.atualizacoes;

  async function rodar(
    qual: "salvar" | "testar",
    acao: () => Promise<{ ok: true } | { ok: false; erro: string }>,
    sucesso: { titulo: string; descricao: string },
  ) {
    setOcupado(qual);
    setErro(null);
    try {
      const r = await acao();
      if (r.ok) avisar({ tom: "sucesso", ...sucesso });
      else setErro(r.erro);
      await clienteQuery.invalidateQueries({ queryKey: chaves.barbearia.whatsapp });
    } catch (causa) {
      console.error("[BARBOS] aviso no WhatsApp:", causa);
      setErro("Não consegui falar com o servidor. Tente de novo.");
    } finally {
      setOcupado(null);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void rodar(
          "salvar",
          () => salvarAvisosNoWhatsApp({ telefone, agendamentos, atualizacoes }),
          agendamentos || atualizacoes
            ? { titulo: "Aviso salvo", descricao: "Mande um teste para conferir se chega." }
            : { titulo: "Aviso desligado", descricao: "O BARBOS não manda mais mensagem." },
        );
      }}
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Aviso no WhatsApp</h2>
        <p className="text-sm text-muted-foreground">
          O BARBOS manda mensagem para o número que você escolher.
        </p>
      </div>

      <Campo rotulo="WhatsApp que recebe" ajuda="Com DDD. Este número não aparece para os clientes.">
        <Input
          type="tel"
          inputMode="tel"
          value={telefone}
          onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
          placeholder="(11) 98765-4321"
          disabled={ocupado !== null}
          required
        />
      </Campo>

      <div className="flex flex-col">
        <Opcao
          htmlFor="whatsapp-agendamentos"
          rotulo="Agendamento novo"
          ajuda="Quando um cliente marca pelo link. O que a equipe marca não avisa."
          controle={
            <Checkbox
              id="whatsapp-agendamentos"
              checked={agendamentos}
              onCheckedChange={(v) => setAgendamentos(v === true)}
              disabled={ocupado !== null}
            />
          }
        />
        <Opcao
          htmlFor="whatsapp-atualizacoes"
          rotulo="Novidades do BARBOS"
          ajuda="Quando sai uma versão nova do sistema."
          controle={
            <Checkbox
              id="whatsapp-atualizacoes"
              checked={atualizacoes}
              onCheckedChange={(v) => setAtualizacoes(v === true)}
              disabled={ocupado !== null}
            />
          }
        />
      </div>

      {erro ? <Alerta>{erro}</Alerta> : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" variant="secondary" disabled={ocupado !== null || (salvo && !mudou)}>
          {ocupado === "salvar" ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar aviso
        </Button>
        {salvo ? (
          <Button
            type="button"
            variant="outline"
            // Com mudança por salvar, o teste iria para o número antigo.
            disabled={ocupado !== null || mudou}
            onClick={() =>
              rodar("testar", testarWhatsApp, {
                titulo: "Teste enviado",
                descricao: "Deve chegar em alguns segundos.",
              })
            }
          >
            {ocupado === "testar" ? <Loader2 className="animate-spin" /> : <Send />}
            Mandar teste
          </Button>
        ) : null}
      </div>

      {avisos.ultimo ? (
        <p className="text-sm text-muted-foreground">
          Última mensagem: {momentoPorExtenso(avisos.ultimo.em)},{" "}
          {avisos.ultimo.situacao === "falhou"
            ? `não chegou. ${avisos.ultimo.erro ?? ""}`
            : SITUACAO[avisos.ultimo.situacao]}
        </p>
      ) : null}
    </form>
  );
}
