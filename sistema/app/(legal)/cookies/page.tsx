import type { Metadata } from "next";

import { BotaoEscolherCookies } from "@/components/cookies/botao-escolher";
import { Documento, LinkDoTexto, Secao } from "@/components/legal/texto";
import { CATEGORIAS, COOKIE_DA_ESCOLHA, DIAS_DA_ESCOLHA } from "@/lib/cookies/categorias";
import { COOKIE_PEDIU_RECUPERACAO, COOKIE_RECUPERACAO } from "@/lib/auth/recuperacao";
import { CHAVE_DO_CONTADOR } from "@/lib/dashboard/registro-manual";
import { VERSAO_COOKIES } from "@/lib/legal/documentos";

export const metadata: Metadata = {
  title: "Política de Cookies",
  description: "O que o BARBOS guarda no seu navegador, e como escolher.",
};

const INDICE = [
  { id: "o-que-e", titulo: "O que é um cookie" },
  { id: "necessarios", titulo: "Necessários" },
  { id: "opcionais", titulo: "Opcionais" },
  { id: "nao-usamos", titulo: "O que não usamos" },
  { id: "mudar", titulo: "Como mudar a escolha" },
] as const;

type Item = { nome: string; paraQue: string; onde: string; prazo: string };

/** Tudo que o sistema grava no navegador. Gravou algo novo, entra aqui. */
const NECESSARIOS: Item[] = [
  {
    nome: "sb-…-auth-token",
    paraQue: "Mantém você conectado na conta. Pode vir dividido em partes.",
    onde: "Cookie",
    prazo: "Até sair da conta, no máximo 400 dias",
  },
  {
    nome: "sb-…-auth-token-code-verifier",
    paraQue: "Confirma que o link do e-mail foi aberto por quem pediu.",
    onde: "Cookie",
    prazo: "Até o link ser usado, no máximo 400 dias",
  },
  {
    nome: COOKIE_PEDIU_RECUPERACAO,
    paraQue: "Lembra que você pediu para recuperar a senha.",
    onde: "Cookie",
    prazo: "1 hora",
  },
  {
    nome: COOKIE_RECUPERACAO,
    paraQue: "Libera a tela de criar uma senha nova.",
    onde: "Cookie",
    prazo: "15 minutos",
  },
  {
    nome: COOKIE_DA_ESCOLHA,
    paraQue: "Lembra a sua escolha de cookies.",
    onde: "Cookie",
    prazo: `${DIAS_DA_ESCOLHA} dias`,
  },
  {
    nome: "barbos-recarregou-por-versao",
    paraQue: "Evita recarregar a página sem parar quando o sistema é atualizado.",
    onde: "Armazenamento da aba",
    prazo: "Até fechar a aba",
  },
  {
    nome: `${CHAVE_DO_CONTADOR}-…`,
    paraQue:
      "Guarda o contador do Registro manual até a barbearia lançar no dashboard.",
    onde: "Armazenamento local",
    prazo: "Até lançar ou limpar o navegador",
  },
];

function Itens({ itens }: { itens: Item[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {itens.map((i) => (
        <li key={i.nome} className="rounded-xl border border-border bg-card p-4">
          <p className="font-mono text-sm font-semibold break-all">{i.nome}</p>
          <p className="mt-1">{i.paraQue}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {i.onde} · {i.prazo}
          </p>
        </li>
      ))}
    </ul>
  );
}

export default function CookiesPage() {
  const secao = (id: (typeof INDICE)[number]["id"]) => ({ id, indice: INDICE });

  return (
    <Documento
      titulo="Política de Cookies"
      versao={VERSAO_COOKIES}
      indice={INDICE}
      resumo={
        <div className="flex flex-col gap-4">
          <p>
            O que o BARBOS guarda no seu navegador, para quê e por quanto tempo.
            Você decide sobre o que é opcional.
          </p>
          <BotaoEscolherCookies />
        </div>
      }
    >
      <Secao {...secao("o-que-e")}>
        <p>
          É uma informação pequena que o site guarda no seu navegador. Aqui a
          palavra vale também para o armazenamento local, que faz o mesmo
          papel. Esta página vale para www.barboss.com.br, inclusive a loja e o
          link de agendamento. O site de apresentação, site.barboss.com.br, não
          guarda nada.
        </p>
      </Secao>

      <Secao {...secao("necessarios")}>
        <p>Sem eles o sistema não funciona, por isso não dependem de permissão.</p>
        <Itens itens={NECESSARIOS} />
      </Secao>

      <Secao {...secao("opcionais")}>
        <p>
          Só são gravados se você aceitar. Recusando, o que já estava gravado é
          apagado.
        </p>
        <Itens
          itens={CATEGORIAS.flatMap((c) =>
            c.chaves.map((chave) => ({
              nome: chave,
              paraQue: `${c.titulo}: ${c.descricao.charAt(0).toLowerCase()}${c.descricao.slice(1)}`,
              onde: "Armazenamento local",
              prazo: "Até você recusar ou limpar o navegador",
            })),
          )}
        />
      </Secao>

      <Secao {...secao("nao-usamos")}>
        <p>
          Nenhum cookie de anúncio, de medição de audiência ou de rede social.
          Se um dia usarmos, eles entram nesta página e a pergunta é feita de
          novo antes.
        </p>
        <p>
          O pagamento abre na página do Asaas, e os botões de WhatsApp abrem o
          WhatsApp: lá valem as regras deles. O aviso de agendamento no celular
          não é cookie; ele tem a própria permissão e só liga se você pedir.
        </p>
      </Secao>

      <Secao {...secao("mudar")}>
        <p>
          Use o botão no começo desta página, a qualquer momento. A escolha vale
          para este navegador e é perguntada de novo depois de {DIAS_DA_ESCOLHA}{" "}
          dias. Você também pode apagar tudo nas configurações do navegador;
          nesse caso, vai precisar entrar na conta de novo.
        </p>
        <p>
          Veja também a{" "}
          <LinkDoTexto href="/privacidade">Política de Privacidade</LinkDoTexto>.
        </p>
      </Secao>
    </Documento>
  );
}
