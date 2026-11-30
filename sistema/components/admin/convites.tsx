"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Mail, RefreshCw, Send, X } from "lucide-react";

import {
  cancelarConvite,
  convidarBarbearia,
  listarConvites,
  reenviarConvite,
} from "@/app/(sistema)/admin/acoes";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  CONVITE_EMAIL_MAX,
  CONVITE_MESES_MAX,
  CONVITE_NOME_MAX,
  emailValido,
  mesesPorExtenso,
  mesesValidos,
  type ConviteCriado,
  type ConviteDeBarbearia,
} from "@/lib/admin/tipos";
import { ASSUNTO_DO_CONVITE, mensagemDoConvite } from "@/lib/admin/mensagem-convite";
import { dadosOuErro } from "@/lib/consulta";
import { diaDoMomento, sanitizarNome } from "@/lib/formato";
import { chaves } from "@/lib/query";

/**
 * Convidar barbearia (0048): o Painel Admin cria o convite e a tela entrega a
 * mensagem pronta, para o WhatsApp ou o e-mail.
 *
 * Com a chave do Resend na Vercel (`envioLigado`), o sistema também manda o
 * e-mail (0049). Sem ela, nada na tela fala de envio: um botão que sempre
 * falha e um aviso em todo convite seriam só ruído.
 */

function BotoesDaMensagem({ convite }: { convite: ConviteDeBarbearia }) {
  const [copiado, setCopiado] = useState(false);
  const { avisar } = useToast();

  async function copiar() {
    try {
      await navigator.clipboard.writeText(mensagemDoConvite(convite, window.location.origin));
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch (causa) {
      console.error("[BARBOS] copiar convite:", causa);
      avisar({
        tom: "erro",
        titulo: "Não consegui copiar",
        descricao: "O navegador bloqueou a cópia. Use “Abrir no e-mail”.",
      });
    }
  }

  function abrirNoEmail() {
    const corpo = encodeURIComponent(mensagemDoConvite(convite, window.location.origin));
    window.location.href = `mailto:${encodeURIComponent(convite.email)}?subject=${encodeURIComponent(ASSUNTO_DO_CONVITE)}&body=${corpo}`;
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={copiar}>
        {copiado ? <Check /> : <Copy />}
        {copiado ? "Copiada" : "Copiar mensagem"}
      </Button>
      <Button type="button" variant="outline" onClick={abrirNoEmail}>
        <Mail />
        Abrir no e-mail
      </Button>
      <span aria-live="polite" className="sr-only">
        {copiado ? "Mensagem copiada." : ""}
      </span>
    </>
  );
}

/** "Reenviar e-mail", ou "Enviar e-mail" para o que nunca saiu. */
function BotaoDeEnvio({ convite }: { convite: ConviteDeBarbearia }) {
  const [pendente, setPendente] = useState(false);
  const { avisar } = useToast();
  const clienteQuery = useQueryClient();

  async function enviar() {
    setPendente(true);
    try {
      const resultado = await reenviarConvite(convite.id);
      if (!resultado.ok) {
        avisar({ tom: "erro", titulo: "O e-mail não saiu", descricao: resultado.erro });
        return;
      }
      avisar({ tom: "sucesso", titulo: "E-mail enviado", descricao: convite.email });
      await clienteQuery.invalidateQueries({ queryKey: chaves.admin.convites });
    } catch (causa) {
      console.error("[BARBOS] reenviar convite:", causa);
      avisar({
        tom: "erro",
        titulo: "O e-mail não saiu",
        descricao: "Não consegui falar com o servidor. Recarregue a página e tente de novo.",
      });
    } finally {
      setPendente(false);
    }
  }

  return (
    <Button type="button" variant="outline" onClick={enviar} disabled={pendente}>
      <Send />
      {pendente ? "Enviando…" : convite.enviadoEm ? "Reenviar e-mail" : "Enviar e-mail"}
    </Button>
  );
}

type Erros = { email?: string; meses?: string };

export function ConvidarBarbearia({
  aberto,
  envioLigado,
  aoFechar,
}: {
  aberto: boolean;
  envioLigado: boolean;
  aoFechar: () => void;
}) {
  const [email, setEmail] = useState("");
  const [nome, setNome] = useState("");
  const [meses, setMeses] = useState("1");
  const [erros, setErros] = useState<Erros>({});
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, setPendente] = useState(false);
  const [criado, setCriado] = useState<ConviteCriado | null>(null);
  const clienteQuery = useQueryClient();
  const enviado = Boolean(criado?.convite.enviadoEm);

  async function convidar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    const novos: Erros = {};
    if (!emailValido(email.trim())) novos.email = "Escreva um e-mail válido.";
    if (!mesesValidos(Number(meses))) {
      novos.meses = `Escreva um número de 1 a ${CONVITE_MESES_MAX}.`;
    }
    setErros(novos);
    if (novos.email || novos.meses) return;

    setPendente(true);
    try {
      const resultado = await convidarBarbearia({ email, nome, meses: Number(meses) });
      if (!resultado.ok) {
        setErro(resultado.erro);
        return;
      }
      setCriado(resultado.dados);
      await clienteQuery.invalidateQueries({ queryKey: chaves.admin.convites });
    } catch (causa) {
      console.error("[BARBOS] convidar barbearia:", causa);
      setErro("Não consegui falar com o servidor. Recarregue a página e tente de novo.");
    } finally {
      setPendente(false);
    }
  }

  return (
    <Modal
      aberto={aberto}
      aoMudarAberto={(v) => {
        if (!v && !pendente) aoFechar();
      }}
      titulo={
        criado
          ? enviado
            ? "Convite enviado"
            : "Convite criado"
          : "Convidar barbearia"
      }
      descricao={
        criado
          ? enviado
            ? "A barbearia já pode criar a conta."
            : "Falta mandar a mensagem para a barbearia."
          : "Ela cria a conta pelo link, sem passar pelo pagamento."
      }
      rodape={
        criado ? (
          <Button type="button" size="lg" onClick={aoFechar}>
            Concluir
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" onClick={aoFechar} disabled={pendente}>
              Cancelar
            </Button>
            <Button type="submit" form="formulario-convite" size="lg" disabled={pendente}>
              {envioLigado
                ? pendente
                  ? "Enviando…"
                  : "Enviar convite"
                : pendente
                  ? "Criando…"
                  : "Criar convite"}
            </Button>
          </>
        )
      }
    >
      {criado ? (
        <div className="flex flex-col gap-4">
          {criado.falhaNoEnvio ? (
            <Alerta tom="aviso" titulo="O e-mail não saiu">
              {criado.falhaNoEnvio} O convite vale assim mesmo: mande a mensagem
              abaixo, ou tente o envio de novo em Convites pendentes.
            </Alerta>
          ) : null}
          {enviado ? (
            <Alerta tom="sucesso" titulo="E-mail enviado">
              Foi para <span className="break-all">{criado.convite.email}</span>. Se
              não aparecer, peça para olhar no spam, ou mande a mensagem abaixo no
              WhatsApp.
            </Alerta>
          ) : null}
          <p
            className="rounded-lg border border-border bg-secondary/40 p-4 text-base break-words whitespace-pre-line"
            aria-label="Mensagem do convite"
          >
            {mensagemDoConvite(criado.convite, window.location.origin)}
          </p>
          <div className="flex flex-wrap gap-2">
            <BotoesDaMensagem convite={criado.convite} />
          </div>
        </div>
      ) : (
        <form
          id="formulario-convite"
          onSubmit={convidar}
          noValidate
          className="flex flex-col gap-5"
        >
          <Campo
            rotulo="E-mail da barbearia"
            ajuda="Só este e-mail consegue usar o convite."
            erro={erros.email}
          >
            <Input
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={CONVITE_EMAIL_MAX}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contato@barbearia.com.br"
            />
          </Campo>

          <Campo
            rotulo="Nome da barbearia"
            opcional
            ajuda="Já vai preenchido no cadastro. Ela pode mudar."
          >
            <Input
              autoComplete="off"
              maxLength={CONVITE_NOME_MAX}
              value={nome}
              onChange={(e) => setNome(sanitizarNome(e.target.value))}
            />
          </Campo>

          <Campo
            rotulo="Meses de acesso"
            ajuda="Contam do dia em que a conta for criada. O plano fica “Liberada à mão”, e no fim do prazo o acesso bloqueia sozinho."
            erro={erros.meses}
          >
            <Input
              inputMode="numeric"
              autoComplete="off"
              maxLength={2}
              value={meses}
              onChange={(e) => setMeses(e.target.value.replace(/\D/g, ""))}
              className="max-w-28"
            />
          </Campo>

          {erro ? <Alerta>{erro}</Alerta> : null}
        </form>
      )}
    </Modal>
  );
}

/**
 * Os convites que ainda não viraram conta. Some quando não há nenhum: o
 * botão de convidar já está no topo, e um cartão vazio permanente só
 * empurraria a lista de contas para baixo.
 */
export function ConvitesPendentes({ envioLigado }: { envioLigado: boolean }) {
  const [paraCancelar, setParaCancelar] = useState<ConviteDeBarbearia | null>(null);
  const { data, isError, error, refetch, isRefetching } = useQuery({
    queryKey: chaves.admin.convites,
    queryFn: () => dadosOuErro(listarConvites()),
  });

  if (isError) {
    return (
      <Alerta
        titulo="Os convites não carregaram"
        acao={
          <Button variant="outline" onClick={() => refetch()} disabled={isRefetching}>
            <RefreshCw className={isRefetching ? "animate-spin" : undefined} />
            Tentar de novo
          </Button>
        }
      >
        {error instanceof Error ? error.message : "Tente de novo."}
      </Alerta>
    );
  }

  const convites = data ?? [];

  return (
    <>
      {convites.length > 0 ? (
        <section
          aria-labelledby="convites-pendentes"
          className="flex flex-col overflow-hidden rounded-lg border border-border bg-card"
        >
          <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
            <h2 id="convites-pendentes" className="font-semibold">
              Convites pendentes
            </h2>
            <span className="text-sm text-muted-foreground" data-numero>
              {convites.length === 1 ? "1 convite" : `${convites.length} convites`}
            </span>
          </header>
          <ul>
            {convites.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="font-medium break-all">{c.nome ?? c.email}</p>
                  <p className="text-sm break-all text-muted-foreground" data-numero>
                    {c.nome ? `${c.email} · ` : ""}
                    {mesesPorExtenso(c.meses)} de acesso ·{" "}
                    {c.enviadoEm ? (
                      <>
                        e-mail enviado em{" "}
                        <time dateTime={c.enviadoEm}>{diaDoMomento(c.enviadoEm)}</time>
                      </>
                    ) : envioLigado ? (
                      <span className="font-medium text-atendendo">
                        e-mail não enviado
                      </span>
                    ) : (
                      <>
                        criado em{" "}
                        <time dateTime={c.criadoEm}>{diaDoMomento(c.criadoEm)}</time>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {envioLigado ? <BotaoDeEnvio convite={c} /> : null}
                  <BotoesDaMensagem convite={c} />
                  <Button
                    variant="ghost"
                    onClick={() => setParaCancelar(c)}
                    aria-label={`Cancelar o convite de ${c.email}`}
                    className="text-muted-foreground hover:text-faltou"
                  >
                    <X />
                    Cancelar convite
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ConfirmarCancelamento alvo={paraCancelar} aoFechar={() => setParaCancelar(null)} />
    </>
  );
}

function ConfirmarCancelamento({
  alvo,
  aoFechar,
}: {
  alvo: ConviteDeBarbearia | null;
  aoFechar: () => void;
}) {
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const { avisar } = useToast();
  const clienteQuery = useQueryClient();

  function fechar() {
    setErro(null);
    aoFechar();
  }

  async function cancelar() {
    if (!alvo) return;
    setErro(null);
    setPendente(true);
    try {
      const resultado = await cancelarConvite(alvo.id);
      if (!resultado.ok) {
        // O modal fica aberto com o erro: fechar levaria a explicação junto.
        setErro(resultado.erro);
        return;
      }
      avisar({ tom: "sucesso", titulo: "Convite cancelado" });
      fechar();
      await clienteQuery.invalidateQueries({ queryKey: chaves.admin.convites });
    } catch (causa) {
      console.error("[BARBOS] cancelar convite:", causa);
      setErro("Não consegui falar com o servidor. Recarregue a página e tente de novo.");
    } finally {
      setPendente(false);
    }
  }

  return (
    <Modal
      aberto={alvo !== null}
      aoMudarAberto={(v) => {
        if (!v && !pendente) fechar();
      }}
      tamanho="pequeno"
      titulo="Cancelar convite?"
      rodape={
        <>
          <Button type="button" variant="outline" onClick={fechar} disabled={pendente}>
            Manter convite
          </Button>
          <Button type="button" variant="destructive" onClick={cancelar} disabled={pendente}>
            <X />
            {pendente ? "Cancelando…" : "Cancelar convite"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>
          O link mandado para <strong className="break-all">{alvo?.email}</strong> deixa
          de funcionar. Dá para convidar de novo depois.
        </p>
        {erro ? <Alerta>{erro}</Alerta> : null}
      </div>
    </Modal>
  );
}
