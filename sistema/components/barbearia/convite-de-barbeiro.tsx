"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, X } from "lucide-react";

import {
  cancelarConviteDeBarbeiro,
  gerarConvite,
} from "@/app/(sistema)/barbearia/acoes-convite";
import { IconeWhatsApp } from "@/components/marca/icone-whatsapp";
import { Alerta } from "@/components/ui/alerta";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { mensagemDoConviteDeBarbeiro } from "@/lib/barbearia/mensagem-convite";
import type { Barbeiro, ConviteDeBarbeiro } from "@/lib/barbearia/tipos";
import { momentoPorExtenso } from "@/lib/formato";
import { chaves } from "@/lib/query";

const SEM_REDE =
  "Não consegui falar com o servidor. Recarregue a página e tente de novo.";

/** Copia a mensagem. Só copia: não muda link, prazo nem situação. */
export function BotaoCopiarMensagem({
  convite,
  barbearia,
  principal = false,
  aoFalhar,
}: {
  convite: ConviteDeBarbeiro;
  barbearia: string;
  principal?: boolean;
  /** O navegador negou: quem chama mostra o texto para copiar à mão. */
  aoFalhar: () => void;
}) {
  const [copiada, setCopiada] = useState(false);
  const { avisar } = useToast();

  async function copiar() {
    const mensagem = mensagemDoConviteDeBarbeiro(convite, barbearia, window.location.origin);
    if (!mensagem) return;
    try {
      await navigator.clipboard.writeText(mensagem);
    } catch {
      // Sem o erro no log: ele pode trazer o texto, que tem o link.
      aoFalhar();
      return;
    }
    setCopiada(true);
    window.setTimeout(() => setCopiada(false), 2500);
    avisar({ tom: "sucesso", titulo: "Mensagem copiada!", descricao: "Agora é só colar na conversa." });
  }

  return (
    <Button
      type="button"
      size={principal ? "lg" : "default"}
      variant={principal ? "default" : "outline"}
      className={principal ? "w-full" : undefined}
      onClick={copiar}
    >
      {copiada ? <Check /> : <IconeWhatsApp />}
      {copiada
        ? "Mensagem copiada!"
        : principal
          ? "Copiar mensagem para WhatsApp"
          : "Copiar mensagem"}
    </Button>
  );
}

/**
 * Convidar um barbeiro (0052): pede o e-mail e, no mesmo modal, mostra a
 * mensagem pronta. Quem envia é a barbearia, à mão.
 */
export function DialogoConvite({
  barbearia,
  barbeiro,
  aberto: conviteAberto,
  aoFechar,
}: {
  barbearia: string;
  /** Quem já está na equipe. Null = profissional novo. */
  barbeiro: Barbeiro | null;
  /** Convite que já existe: abre direto na mensagem. */
  aberto?: ConviteDeBarbeiro;
  aoFechar: () => void;
}) {
  const clienteQuery = useQueryClient();
  const [email, setEmail] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, setPendente] = useState(false);
  const [gerado, setGerado] = useState(conviteAberto ?? null);
  const [jaExistia, setJaExistia] = useState(Boolean(conviteAberto));
  const [copiaFalhou, setCopiaFalhou] = useState(Boolean(conviteAberto));
  const texto = useRef<HTMLTextAreaElement>(null);

  async function gerar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setPendente(true);
    try {
      const r = await gerarConvite(email, barbeiro?.id ?? null);
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      setGerado(r.convite);
      setJaExistia(r.jaExistia);
      await clienteQuery.invalidateQueries({ queryKey: chaves.barbearia.acessos });
    } catch {
      setErro(SEM_REDE);
    } finally {
      setPendente(false);
    }
  }

  const mensagem = gerado
    ? (mensagemDoConviteDeBarbeiro(gerado, barbearia, window.location.origin) ?? "")
    : "";

  return (
    <Modal
      aberto
      aoMudarAberto={(v) => {
        if (!v && !pendente) aoFechar();
      }}
      titulo={
        gerado
          ? jaExistia
            ? "Convite pendente"
            : "Convite gerado com sucesso!"
          : barbeiro
            ? "Convidar para acessar"
            : "Convidar barbeiro"
      }
      descricao={
        gerado
          ? "Falta enviar a mensagem para o barbeiro."
          : "Ele entra com a própria senha e usa agenda, estoque, dashboard e loja."
      }
      rodape={
        gerado ? (
          <Button type="button" variant="outline" onClick={aoFechar}>
            Concluir
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" onClick={aoFechar} disabled={pendente}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" form="convite-de-barbeiro" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : null}
              Gerar convite
            </Button>
          </>
        )
      }
    >
      {gerado ? (
        <div className="flex flex-col gap-4">
          <dl className="grid gap-3 text-base sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-sm text-muted-foreground">E-mail de acesso</dt>
              <dd className="font-medium break-all">{gerado.email}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Válido até</dt>
              <dd className="font-medium" data-numero>
                {momentoPorExtenso(gerado.expiraEm)}
              </dd>
            </div>
          </dl>
          <BotaoCopiarMensagem
            principal
            convite={gerado}
            barbearia={barbearia}
            aoFalhar={() => {
              setCopiaFalhou(true);
              // Depois da pintura: o campo só existe a partir de agora.
              window.setTimeout(() => {
                texto.current?.focus();
                texto.current?.select();
              });
            }}
          />
          {copiaFalhou ? (
            <Campo
              rotulo="Mensagem"
              ajuda="Se o botão não copiar, selecione o texto e copie à mão."
            >
              <Textarea
                ref={texto}
                readOnly
                rows={12}
                value={mensagem}
                onFocus={(e) => e.target.select()}
              />
            </Campo>
          ) : (
            <p
              aria-label="Prévia da mensagem"
              className="rounded-lg border border-border bg-secondary/40 p-4 text-base break-words whitespace-pre-line"
            >
              {mensagem}
            </p>
          )}
        </div>
      ) : (
        <form
          id="convite-de-barbeiro"
          onSubmit={gerar}
          noValidate
          className="flex flex-col gap-5"
        >
          {barbeiro ? (
            <div className="flex items-center gap-3">
              <Avatar nome={barbeiro.nome} foto={barbeiro.foto} />
              <div className="min-w-0">
                <p className="truncate font-semibold">{barbeiro.nome}</p>
                <p className="text-sm text-muted-foreground">
                  A agenda e o histórico dele continuam os mesmos.
                </p>
              </div>
            </div>
          ) : (
            <Alerta tom="info">
              Só para quem ainda não está na equipe. Se ele já aparece na lista, use
              “Convidar para acessar” na linha dele, e a agenda continua a mesma.
            </Alerta>
          )}
          <Campo rotulo="E-mail do barbeiro" ajuda="Só este e-mail consegue usar o convite.">
            <Input
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={254}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="barbeiro@email.com"
            />
          </Campo>
          {erro ? <Alerta>{erro}</Alerta> : null}
        </form>
      )}
    </Modal>
  );
}

export function ConfirmarCancelamentoDoConvite({
  convite,
  aoFechar,
}: {
  convite: ConviteDeBarbeiro;
  aoFechar: () => void;
}) {
  const clienteQuery = useQueryClient();
  const { avisar } = useToast();
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function cancelar() {
    setErro(null);
    setPendente(true);
    try {
      const r = await cancelarConviteDeBarbeiro(convite.id);
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      avisar({ tom: "sucesso", titulo: "Convite cancelado" });
      aoFechar();
    } catch {
      setErro(SEM_REDE);
    } finally {
      setPendente(false);
      // Também quando recusou: ele pode ter acabado de aceitar.
      await clienteQuery.invalidateQueries({ queryKey: chaves.barbearia.todas });
    }
  }

  return (
    <Modal
      aberto
      aoMudarAberto={(v) => {
        if (!v && !pendente) aoFechar();
      }}
      tamanho="pequeno"
      titulo="Cancelar convite?"
      rodape={
        <>
          <Button type="button" variant="outline" onClick={aoFechar} disabled={pendente}>
            Manter convite
          </Button>
          <Button type="button" variant="destructive" onClick={cancelar} disabled={pendente}>
            <X />
            Cancelar convite
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>
          O link enviado para <strong className="break-all">{convite.email}</strong> deixa
          de funcionar. Dá para convidar de novo depois.
        </p>
        {erro ? <Alerta>{erro}</Alerta> : null}
      </div>
    </Modal>
  );
}
