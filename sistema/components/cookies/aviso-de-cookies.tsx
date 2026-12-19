"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { Opcao } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { Modal } from "@/components/ui/modal";
import { CATEGORIAS, CHAVE_DO_TEMA, TODAS, type Categoria } from "@/lib/cookies/categorias";
import { aoPedirEscolha, guardarEscolha, useEscolha } from "@/lib/cookies/consentimento";

/**
 * O aviso de cookies e o painel de escolha. Mora no layout raiz: vale no
 * login, no sistema, na loja e no link de agendamento.
 *
 * - **Recusar é tão fácil quanto aceitar**: mesmo tamanho, mesma cor, lado a
 *   lado. Nenhum é âmbar — o âmbar da tela é da ação que a pessoa veio
 *   fazer.
 * - **Não trava a tela.** Dá para usar tudo sem responder; enquanto não
 *   responde, nada opcional é gravado.
 * - **`sticky`, não `fixed`**: no fim da página o cartão ocupa o próprio
 *   lugar, então nunca esconde o botão de um formulário.
 * - **Para em cima da barra fixa do rodapé**, onde houver uma (agenda no
 *   celular, pedido da loja): a regra é `.aviso-de-cookies`, no
 *   `globals.css`. Cobrindo a barra, ele tirava o "Novo agendamento" de
 *   quem ainda não tinha respondido. Barra fixa nova leva a classe.
 * - Nasce só depois de hidratar, porque quem sabe da escolha é o navegador:
 *   ler o cookie no servidor tornaria dinâmica toda página do sistema.
 */
export function AvisoDeCookies() {
  const escolha = useEscolha();
  const { theme, setTheme } = useTheme();
  const [aberto, setAberto] = useState(false);
  // Muda a cada abertura: as caixas renascem com o que está valendo.
  const [sessao, setSessao] = useState(0);
  const idDoTitulo = useId();

  useEffect(
    () =>
      aoPedirEscolha(() => {
        setSessao((n) => n + 1);
        setAberto(true);
      }),
    [],
  );

  // Apagar o tema numa aba avisa as outras, e o `next-themes` delas responde
  // GRAVANDO "system" — o que a pessoa acabou de recusar. `capture` faz este
  // ouvinte rodar antes do dele.
  useEffect(() => {
    function segurar(evento: StorageEvent) {
      if (evento.key === CHAVE_DO_TEMA && evento.newValue === null) {
        evento.stopImmediatePropagation();
      }
    }
    window.addEventListener("storage", segurar, true);
    return () => window.removeEventListener("storage", segurar, true);
  }, []);

  function escolher(aceitas: readonly Categoria[]) {
    guardarEscolha(aceitas);
    // Aceitou lembrar do tema: o que está na tela agora é o que fica.
    if (aceitas.includes("aparencia") && theme && theme !== "system") {
      setTheme(theme);
    }
    setAberto(false);
  }

  return (
    <>
      {escolha.estado === "pendente" ? (
        <div className="aviso-de-cookies sticky z-30 flex justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
          <section
            aria-labelledby={idDoTitulo}
            className="flex w-full max-w-4xl flex-col gap-4 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg sm:p-5 lg:flex-row lg:items-center lg:gap-6"
          >
            <div className="min-w-0 flex-1">
              <h2 id={idDoTitulo} className="flex items-center gap-2 font-semibold">
                <Cookie className="size-5 shrink-0" aria-hidden="true" />
                Cookies no BARBOS
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Usamos os necessários para o sistema funcionar. Os opcionais só
                lembram suas preferências, e você decide. Nenhum é de anúncio.{" "}
                <Link
                  href="/cookies"
                  className="font-semibold text-foreground underline underline-offset-4"
                >
                  Saber mais
                </Link>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 lg:flex lg:shrink-0">
              <Button variant="outline" onClick={() => escolher([])}>
                Só necessários
              </Button>
              <Button variant="outline" onClick={() => escolher(TODAS)}>
                Aceitar todos
              </Button>
              <Button
                variant="ghost"
                className="col-span-2"
                onClick={() => {
                  setSessao((n) => n + 1);
                  setAberto(true);
                }}
              >
                Escolher
              </Button>
            </div>
          </section>
        </div>
      ) : null}

      <PainelDeEscolha
        key={sessao}
        aberto={aberto}
        aoMudarAberto={setAberto}
        inicial={escolha.estado === "feita" ? escolha.aceitas : []}
        aoEscolher={escolher}
      />
    </>
  );
}

/** Nada vem marcado de fábrica: caixa pré-marcada não é consentimento. */
function PainelDeEscolha({
  aberto,
  aoMudarAberto,
  inicial,
  aoEscolher,
}: {
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
  inicial: readonly Categoria[];
  aoEscolher: (aceitas: readonly Categoria[]) => void;
}) {
  const [marcadas, setMarcadas] = useState<readonly Categoria[]>(inicial);
  const id = useId();

  return (
    <Modal
      aberto={aberto}
      aoMudarAberto={aoMudarAberto}
      titulo="Escolher cookies"
      descricao="Marque o que o BARBOS pode guardar neste navegador."
      rodape={
        <>
          <Button variant="outline" onClick={() => aoEscolher([])}>
            Só necessários
          </Button>
          <Button variant="outline" onClick={() => aoEscolher(TODAS)}>
            Aceitar todos
          </Button>
          <Button onClick={() => aoEscolher(marcadas)}>Salvar escolha</Button>
        </>
      }
    >
      <div className="flex flex-col gap-1">
        <Opcao
          htmlFor={`${id}-necessarios`}
          rotulo="Necessários (sempre ligados)"
          ajuda="Manter você conectado, recuperar a senha e lembrar desta escolha. Sem eles o sistema não funciona."
          // Sem `desabilitado` na linha: só a caixa é travada. O texto explica,
          // e apagado ficaria abaixo do contraste mínimo.
          controle={<Checkbox id={`${id}-necessarios`} checked disabled />}
        />
        {CATEGORIAS.map((c) => (
          <Opcao
            key={c.id}
            htmlFor={`${id}-${c.id}`}
            rotulo={c.titulo}
            ajuda={c.descricao}
            controle={
              <Checkbox
                id={`${id}-${c.id}`}
                checked={marcadas.includes(c.id)}
                onCheckedChange={(v) =>
                  setMarcadas((antes) =>
                    v === true ? [...antes, c.id] : antes.filter((m) => m !== c.id),
                  )
                }
              />
            }
          />
        ))}
      </div>
    </Modal>
  );
}
