import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

import { SUPABASE_CHAVE, SUPABASE_URL } from "@/lib/supabase/config";
import { COOKIE_PERFIL, opcoesDoPerfil } from "@/lib/supabase/perfil";

/**
 * Rotas de entrada: quem JÁ está logado não tem o que fazer nelas e é
 * mandado pra agenda.
 */
const ROTAS_DE_ENTRADA = ["/entrar", "/cadastrar", "/recuperar-senha"];

/**
 * Rotas abertas: não exigem sessão.
 *
 * `/loja` e `/agendar` são abertas mas NÃO são rotas de entrada — quem lê o QR
 * code na parede da barbearia, ou recebe o link de agendamento no WhatsApp,
 * não tem conta; e a dona logada precisa poder abrir as duas telas sem ser
 * expulsa pra agenda. Confundir as duas listas quebra um dos dois lados.
 *
 * `/auth` também está aqui e NÃO em `ROTAS_DE_ENTRADA`, e isso é essencial:
 * ele não é uma tela, é o lugar onde um token de e-mail vira sessão. Enquanto
 * esteve na lista de entrada, quem JÁ estava logado e clicava no link de
 * RECUPERAR SENHA era mandado pra /agenda antes de o token ser consumido — e
 * o fluxo inteiro morria sem mensagem nenhuma. Na barbearia isso é o caso
 * comum, não o raro: o computador do balcão fica com a sessão aberta o dia
 * todo.
 */
const ROTAS_ABERTAS = [
  ...ROTAS_DE_ENTRADA,
  "/auth",
  "/loja",
  "/agendar",
  // ============================================================
  // OS DOIS ARQUIVOS DO APLICATIVO INSTALADO
  // ============================================================
  //
  // `/sw.js` é o service worker que mostra o aviso de agendamento, e
  // `/manifest.webmanifest` é o que permite instalar o BARBOS na tela de
  // início — sem o qual o iPhone não entrega notificação nenhuma.
  //
  // Barrados, os dois voltavam 307 para o login, e o navegador recebia o
  // HTML da tela de entrada no lugar do arquivo: o worker não registra e a
  // instalação não acontece. Pior, falha em silêncio — a tela diz "ligar o
  // aviso" e o botão simplesmente não funciona.
  //
  // Não vaza nada: o worker não lê dado nenhum, e o manifesto só tem nome,
  // cor e ícone. O navegador também pede os dois SEM cookie em várias
  // situações, então exigir sessão aqui seria exigir o impossível.
  "/sw.js",
  "/manifest.webmanifest",
  // ============================================================
  // O PAGAMENTO (0041)
  // ============================================================
  //
  // `/assinar` é para onde vão os botões de plano do site: quem clica ainda
  // não tem conta. `/api/asaas` é o webhook, e quem chama é o Asaas, sem
  // cookie nenhum — barrado, ele recebia 401 e pausava a fila de avisos.
  // Os dois se protegem sozinhos (a rota do webhook cobra o segredo).
  "/assinar",
  "/api/asaas",
  // Quem chama é a Meta, sem cookie. A rota cobra a assinatura (0055).
  "/api/whatsapp",
  // Os documentos legais. Quem está se cadastrando, e o cliente que abriu o
  // link de agendamento, leem sem conta; e quem está com o pagamento
  // pendente também lê os termos que aceitou.
  "/termos",
  "/privacidade",
  "/cookies",
  // O convite do barbeiro (0052). Aberta e NÃO de entrada: quem já está
  // logado também aceita convite por aqui.
  "/convite",
];

/**
 * Telas que são só da barbearia: equipe, dados da casa e o que é da BARBOS.
 * Agenda, estoque, dashboard e loja o barbeiro também usa (0053). Ele volta
 * para a agenda. Isto é conveniência de tela: quem barra o dado
 * é o RLS, que não entrega essas linhas a ele.
 */
const ROTAS_DA_BARBEARIA = [
  "/barbearia",
  "/admin",
  "/notificacoes",
  "/patch-notes",
];

/**
 * Onde a conta logada SEM pagamento em dia ainda pode entrar. Fora daqui,
 * ela é mandada para `/assinatura`. Mandar para uma rota que também
 * barrasse seria um laço de redirecionamento.
 */
const ROTAS_SEM_PAGAMENTO = ["/assinatura"];

function comecaCom(caminho: string, rotas: string[]): boolean {
  return rotas.some(
    (rota) => caminho === rota || caminho.startsWith(`${rota}/`),
  );
}

/** Cookie de sessão do Supabase, inclusive os partidos em pedaços (`.0`, `.1`). */
const COOKIE_SESSAO = /^sb-.+-auth-token(\.\d+)?$/;

/**
 * Proxy do Next 16 (antigo middleware).
 *
 * Renova a sessao a cada navegacao e barra quem nao esta logado.
 *
 * Roda antes de qualquer pagina. Se o Supabase ainda nao estiver configurado,
 * sai do caminho — assim o sistema continua abrindo enquanto as chaves nao
 * foram preenchidas.
 *
 * ATENÇÃO AO LAÇO DE REDIRECIONAMENTO. Este arquivo já causou
 * ERR_TOO_MANY_REDIRECTS de duas formas, e as duas defesas estão marcadas
 * abaixo com "// LAÇO:". Antes de mexer aqui, leia as duas.
 */
export async function proxy(request: NextRequest) {
  if (!SUPABASE_URL || !SUPABASE_CHAVE) return NextResponse.next();

  let resposta = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_CHAVE, {
    ...opcoesDoPerfil(request.cookies.get(COOKIE_PERFIL)?.value),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(paraGravar) {
        paraGravar.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        resposta = NextResponse.next({ request });
        paraGravar.forEach(({ name, value, options }) =>
          resposta.cookies.set(name, value, options),
        );
      },
    },
  });

  const caminho = request.nextUrl.pathname;
  const ehAberta = comecaCom(caminho, ROTAS_ABERTAS);
  const ehDeEntrada = comecaCom(caminho, ROTAS_DE_ENTRADA);
  const ehApi = caminho.startsWith("/api/");

  // getUser() revalida o token no servidor do Supabase. Nao trocar por
  // getSession(), que confia no cookie sem verificar.
  let user = null;
  let alcancouOSupabase = true;
  try {
    ({
      data: { user },
    } = await supabase.auth.getUser());
  } catch (erro) {
    // Supabase fora do ar, sem rede, ou antivírus interceptando o TLS.
    console.error("[BARBOS] falha ao validar sessão:", erro);
    alcancouOSupabase = false;
  }

  // LAÇO 1: falha de transporte NÃO é "deslogado".
  //
  // A interceptação de HTTPS por antivírus é intermitente (ver a seção de
  // Windows no AGENTS.md): uma requisição falha, a seguinte funciona. Se
  // aqui tratássemos a falha como sessão ausente, o resultado seria
  //   /agenda -> falha -> /entrar -> funciona -> /agenda -> falha -> ...
  // até o navegador desistir com ERR_TOO_MANY_REDIRECTS.
  //
  // Não vaza nada deixar passar: quem isola os dados é o RLS do banco, não
  // este arquivo. Sem sessão válida a página abre e não traz linha nenhuma.
  if (!alcancouOSupabase) return resposta;

  if (!user && !ehAberta) {
    // Chamada de dados não segue redirecionamento de forma útil: o fetch
    // acompanha o 307, recebe o HTML do login com status 200, e o `.json()`
    // estoura na cara do usuário. 401 é a resposta honesta.
    if (ehApi) {
      return herdarCookies(
        resposta,
        NextResponse.json({ erro: "Sessão expirada." }, { status: 401 }),
      );
    }

    const destino = request.nextUrl.clone();
    destino.pathname = "/entrar";
    destino.search = "";
    // Guarda onde ele queria ir, pra devolver depois do login.
    if (caminho !== "/" && caminho !== "/agenda") {
      destino.searchParams.set("proximo", caminho);
    }

    const redirecionamento = herdarCookies(
      resposta,
      NextResponse.redirect(destino),
    );

    // Chegar aqui com cookie de sessão presente significa cookie inválido:
    // expirado, de outro projeto, ou partido pela metade. Apagar agora evita
    // que ele fique repetindo a mesma viagem a cada navegação.
    for (const cookie of request.cookies.getAll()) {
      if (COOKIE_SESSAO.test(cookie.name)) {
        redirecionamento.cookies.delete(cookie.name);
      }
    }

    return redirecionamento;
  }

  if (user && ehDeEntrada) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/agenda";
    destino.search = "";
    return herdarCookies(resposta, NextResponse.redirect(destino));
  }

  // PAGAMENTO (0041): conta logada, rota privada, pagamento vencido →
  // tela de assinatura. As rotas abertas (loja, agendar) continuam
  // abertas: a página pública da barbearia segue funcionando, decisão do
  // Gabriel em 10/11/2026.
  //
  // Só bloqueia com a resposta "false" em mãos. Erro na leitura (banco
  // fora, coluna que ainda não existe antes da migração) deixa passar,
  // pelo mesmo motivo do LAÇO 1: falha de transporte não é inadimplência.
  if (user && !ehAberta && !comecaCom(caminho, ROTAS_SEM_PAGAMENTO)) {
    const { papel, pagamentoAtivo } = await lerAcesso(supabase);

    // Barbeiro que saiu da equipe: a conta existe e não abre nada. A tela
    // de assinatura explica (0052).
    if (papel === "nenhum" || pagamentoAtivo === false) {
      if (ehApi) {
        return herdarCookies(
          resposta,
          papel === "nenhum"
            ? NextResponse.json({ erro: "Sem acesso." }, { status: 403 })
            : NextResponse.json({ erro: "Assinatura pendente." }, { status: 402 }),
        );
      }
      const destino = request.nextUrl.clone();
      destino.pathname = "/assinatura";
      destino.search = "";
      return herdarCookies(resposta, NextResponse.redirect(destino));
    }

    if (papel === "barbeiro" && comecaCom(caminho, ROTAS_DA_BARBEARIA)) {
      if (ehApi) {
        return herdarCookies(
          resposta,
          NextResponse.json({ erro: "Sem permissão." }, { status: 403 }),
        );
      }
      const destino = request.nextUrl.clone();
      destino.pathname = "/agenda";
      destino.search = "";
      return herdarCookies(resposta, NextResponse.redirect(destino));
    }
  }

  return resposta;
}

/**
 * Papel e pagamento da conta. Campo ausente = não deu para saber, e aí o
 * proxy não barra. Sem a 0052 no banco, cai na leitura de antes.
 */
async function lerAcesso(
  supabase: ReturnType<typeof createServerClient>,
): Promise<{ papel?: string; pagamentoAtivo?: boolean }> {
  const { data, error } = await supabase.rpc("meu_acesso");
  if (!error && data) {
    const a = data as { papel?: string; barbearia?: { pagamentoAtivo?: boolean } | null };
    return { papel: a.papel, pagamentoAtivo: a.barbearia?.pagamentoAtivo };
  }
  if (error?.code !== "PGRST202") return {};

  const antiga = await supabase
    .from("barbearias")
    .select("pagamento_ativo")
    .maybeSingle();
  return { pagamentoAtivo: antiga.data?.pagamento_ativo };
}

/**
 * LAÇO 2: leva os cookies renovados para a resposta que vai embora.
 *
 * O `getUser()` acima pode ter girado o token — e quando gira, o antigo morre
 * na hora. Esses cookies novos foram escritos em `resposta`, que num
 * redirecionamento é jogada fora. Sem esta cópia o navegador guarda o token
 * velho, já inválido, e a navegação seguinte é barrada de novo:
 *   /entrar -> /agenda -> /entrar -> ...
 *
 * Não é detalhe de organização; é a diferença entre entrar e não entrar.
 */
function herdarCookies(
  origem: NextResponse,
  destino: NextResponse,
): NextResponse {
  for (const cookie of origem.cookies.getAll()) {
    destino.cookies.set(cookie);
  }
  return destino;
}

export const config = {
  matcher: [
    // Tudo, menos estaticos e imagens.
    "/((?!_next/static|_next/image|favicon.ico|marca/|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)",
  ],
};
