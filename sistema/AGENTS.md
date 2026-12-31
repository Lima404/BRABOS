<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
---

# BARBOS — sistema

Sistema de gestão para barbearias. Agenda, serviços, estoque.

**O concorrente é o caderno de papel, não outro software.** O usuário é dono de
barbearia saindo do papel — ele já sabe o que quer ver. Simplicidade e
velocidade valem mais que quantidade de recurso.

## Antes de escrever qualquer coisa visual

Ler `../identidade/design-guide.md`. É a fonte da verdade da marca, e os
contrastes lá foram medidos, não estimados.

## Regras não negociáveis

- **Nenhum hex solto.** Toda cor vem de `app/globals.css` (tokens semânticos:
  `bg-card`, `text-muted-foreground`, `bg-agendado-fundo`…). Hex dentro de
  componente é erro de revisão.
- **Alvo de toque mínimo 44px, ideal 48.** Os tamanhos do `Button` e do `Input`
  do shadcn foram alterados por isso — `size="sm"` e menores existem só pra
  área de mouse, nunca em fluxo tocado durante o atendimento.
- **Texto nunca abaixo de 16px em campo ou conteúdo tocado.** 14px só em apoio,
  12px é o piso absoluto e nunca em informação crítica.
- **Um botão âmbar (`variant="default"`) por tela.** Se tudo é âmbar, nada é ação.
- **Estado nunca só por cor.** Todo badge de estado carrega texto; os que geram
  prejuízo (não compareceu, cancelado) carregam ícone ou tachado também.
- **Tema escuro no mesmo commit que o claro.** Não é enfeite: é a barbearia às
  nove da noite com a tela no balcão.
- **Toda tela precisa de três estados:** carregando, erro e vazio. Nenhum deles
  pode ser beco sem saída — estado vazio sempre com a ação de saída.
- **Nada de controle solto.** Todo campo, escolha, recado e estado vazio sai
  de `components/ui/`. Ver o amostruário em **`/componentes`** — ele mostra as
  peças e diz quando usar cada uma. Peça nova entra lá no mesmo commit.
- **`Alerta` fica na página; `Toast` aparece e some.** O que a pessoa precisa
  reler vai pro `Alerta`; o que confirma ou recusa uma ação que ela acabou de
  fazer vai pro `Toast` (`useToast().avisar(...)`). Os quatro tons vêm de
  `components/ui/tons.ts` — um mapa só, para "erro" não ter dois ícones.
- **Modal é sempre o `Modal` de `components/ui/modal.tsx`.** Nunca montar um
  `DialogContent` na mão: largura, rolagem, rodapé fixo e comportamento no
  celular são decididos lá, uma vez só. `dialog.tsx` é o primitivo e só o
  `Modal` fala com ele. Tamanhos: `pequeno` (confirmação), `medio` (padrão),
  `grande` (formulário com seções), `cheio` (lista longa), e o modo
  `imagem` (uma foto sozinha: sem padding, sem borda, com o tamanho da
  foto até o limite da tela; o título fica só para o leitor de tela). Fluxo de mais de um
  passo usa `aoVoltar` e TROCA o conteúdo — modal por cima de modal, nunca.
- **Ação principal na metade inferior no celular.** A mão que segura o telefone
  alcança o rodapé, não o topo. Ver a barra fixa em `app/agenda/page.tsx`.
- **Dinheiro em centavos (inteiro), nunca float.** Formatação só em `lib/formato.ts`.
- **Horário, preço e quantidade com `tabular-nums`** — já aplicado a `<time>`,
  `[data-numero]` e `td` no `globals.css`.

## Arquitetura

```
app/
  layout.tsx              shell: fontes, faixa, cabeçalho, providers
  providers.tsx           React Query + next-themes (client)
  page.tsx                redireciona pra /agenda
  agenda/page.tsx         server component: prefetch + HydrationBoundary
  api/agendamentos/       rota HTTP
components/
  ui/                     as pecas da interface (amostruario em /componentes)
    button, input, textarea, select, checkbox, radio, switch, badge
    campo.tsx             Campo (rotulo+ajuda+erro) e Opcao (linha de escolha)
    input-data.tsx        InputData, InputSemana e InputMes: todo campo de data
    calendario.tsx        a folhinha dos campos de data e das folgas
    popover.tsx           painel grudado num campo (so o input-data usa)
    modal.tsx             o modal padrao — todo modal passa por ele
    dialog.tsx            primitivo do modal; so o modal.tsx fala com ele
    alerta.tsx            recado na pagina: erro, aviso, info, sucesso
    toast.tsx             recado flutuante (Radix Toast) + useToast()
    tons.ts               os 4 tons: icone e cor, num lugar so
    estado-vazio.tsx      "nao tem nada aqui ainda", sempre com saida
  agenda/                 componentes da agenda
  marca/logo.tsx          lockup, troca por tema
lib/
  tipos.ts                domínio + metadados de estado (ESTADOS)
  repositorio.ts          dados (server-only) — trocar por banco aqui, só aqui
  api.ts                  chamadas do navegador
  query.ts                QueryClient + chaves de cache
  formato.ts              moeda, hora, data em pt-BR
```

**Fluxo de dados:** o server component faz `prefetchQuery` chamando
`lib/repositorio` direto (sem HTTP), e entrega via `HydrationBoundary`. O
client component usa `useQuery` com a mesma chave e reidrata sem refetch. Quando
entrar banco de verdade, só `lib/repositorio.ts` muda.

**Chaves de cache** ficam em `lib/query.ts`. Nunca escrever `queryKey` literal
espalhado pelas telas.

## O endereço: www.barboss.com.br

Comprado em 03/11/2026, registrado com DNS na GoDaddy
(`ns73/ns74.domaincontrol.com`). Os dois nomes — com e sem `www` — estão
no projeto da Vercel, e `barboss.com.br` **redireciona** para o `www`
(308, no `next.config.ts`).

**Um endereço só, e não dois servindo a mesma coisa.** Cookie é por host:
com os dois abertos, quem entrasse pelo `www` e abrisse um link sem ele
apareceria deslogado. E o buscador veria duas versões de cada página.

**`brabos-ruddy.vercel.app` continua de pé e não deve ser removido.**
Link de agendamento já foi mandado por WhatsApp e QR code de loja pode já
estar impresso apontando para lá — papel na parede não se atualiza. O
redirecionamento é só do apelido sem `www`; o endereço da Vercel passa
direto.

**Nada no sistema monta endereço a partir da constante `SITE`**
(`lib/site.ts`), menos o e-mail do convite de barbearia (ver 0049). O link que a barbearia copia sai de
`window.location.origin` e o link do e-mail sai do cabeçalho da
requisição (`origemDaRequisicao`) — por isso a troca de domínio não
exigiu mexer em nenhuma tela. `SITE` serve a quatro coisas só: esse e-mail, o
redirecionamento, o `metadataBase` do layout e, por fora do código, o
valor de `VAPID_CONTATO`.

**Duas coisas vivem FORA do repositório e têm que acompanhar:**

1. **Supabase → Authentication → URL Configuration.** O link de
   confirmação e o de recuperação de senha são montados com o host da
   requisição, e o Supabase só aceita `redirectTo` que esteja na lista de
   Redirect URLs. Sem `https://www.barboss.com.br/**` lá, quem se
   cadastrar pelo domínio novo recebe um e-mail que volta para o Site URL
   antigo — e o fluxo morre sem dizer por quê. Manter o endereço da
   Vercel na lista também, pelo mesmo motivo do QR code. **Nunca usar
   `https://*.vercel.app/**`**: isso abriria o retorno para qualquer
   projeto hospedado na Vercel.
2. **`VAPID_CONTATO`** (variável na Vercel). É a URL que viaja para a
   Apple e o Google em todo aviso de agendamento. Continua apontando para
   o endereço antigo até ser trocada à mão no painel — o que não quebra
   nada enquanto aquele endereço responder.

### As três camadas que evitam pedir duas vezes

Elas resolvem problemas DIFERENTES, e só juntas fecham a conta. Uma tela
nova precisa das três.

**1. Dentro da mesma requisição — `cache()` do React.** O layout lê a
sessão para desenhar a barra, e a página lê de novo. `generateMetadata`
lê a loja para o título da aba, e a página lê de novo. Sem `cache()` são
duas idas ao banco com a mesma resposta. Já estão embrulhados:
`obterSessao`, `obterLojaPorSlug` e `obterAgendaPublica`.

Medido em 23/10/2026, abrindo `/agendar/bicos` contra o MESMO banco:
produção (sem `cache()`) chamava a RPC `agenda_publica_por_chave` **duas
vezes**; com `cache()`, **uma**. Vale por requisição — nunca entre
usuários, o que seria vazar sessão.

Detalhe que surpreende: o Next já junta sozinho duas leituras GET
idênticas no mesmo render, então `obterLojaPorSlug` não melhorou na
medição. Quem não é juntado é POST — e toda RPC do Supabase é POST. É aí
que `cache()` paga.

**2. Entre navegações — `staleTimes` no `next.config.ts`.** O padrão do
Next para rota dinâmica é ZERO: ir da Agenda ao Estoque e voltar remontava
a Agenda inteira no servidor, com todos os `prefetchQuery` de novo, mesmo
com o React Query do navegador cheio de dado fresco. Com 30 segundos,
voltar para a tela que acabou de ser vista não custa nada. 30 é metade do
`staleTime` do React Query (60s) de propósito.

**3. Dentro da tela — React Query.** Toda tela do sistema está no padrão
`prefetch` + `HydrationBoundary` + `useQuery`: Agenda, Dashboard, Estoque,
Barbearia e a Loja pública. **`router.refresh()` não é a ferramenta** para
atualizar lista depois de gravar — ele remonta a página inteira no
servidor, sessão e tudo, para mexer numa tabela que a invalidação resolve.
Ele sobrou num lugar só, e por um motivo: trocar o NOME da barbearia muda
o cabeçalho, que é do layout e não do cache.

A chave da equipe (`chaves.barbearia.barbeiros`) é a MESMA na Agenda, no
Dashboard e na Barbearia. É o que faz cadastrar um barbeiro numa tela
consertar as três.

**Ação de servidor como `queryFn` precisa de seta**: `queryFn: () =>
minhaAcao()`, nunca `queryFn: minhaAcao`. O React Query chama a função com
o contexto dele (que carrega um `AbortSignal`), e ação de servidor
SERIALIZA o que recebe.

## Ordem de construção

Agenda de hoje → novo agendamento → cliente → serviços → estoque → relatório.
A agenda primeiro porque é a única tela aberta todo dia.

## Testar: sempre na barbearia do dono (apelido `BARBOS`)

**O apelido já mudou duas vezes.** Até 18/09/2026 a barbearia de trabalho
era "Gabriel Teste" (slug `gabriel-teste`). O projeto Supabase foi apagado — o
host parou de resolver, que é o que acontece com projeto apagado e não com
projeto pausado — e o banco foi recriado do zero num projeto novo, pelo
`supabase/manutencao/recriar-banco.sql`. A conta renasceu como **BICOS**
(slug `bicos`). Em novembro de 2026 o apelido virou **`BARBOS`** (confirmado
pelo Gabriel em 10/11/2026) — e a trava do `apagar-barbearia.sql` passou
semanas protegendo `bicos`, que não existia mais.

**A segunda conta de teste é a BARBO (apelido `barbo`)**, criada em
10/11/2026 a pedido do Gabriel. É uma barbearia COMUM — sem `admin` —
para ver o sistema como qualquer barbearia vê (o sino, o patch notes, e o
Painel Admin respondendo 404). Fica sempre liberada: um pedido `manual`
pago e sem `acesso_ate`, que não vence (feito com `liberar_barbearia`).
Ela nasceu num login que já existia para o e-mail, órfão desde outubro
(sem linha em `barbearias`): a barbearia foi ligada a ele em vez de
apagar e recriar o login. Também é protegida no `apagar-barbearia.sql`.

Três lugares dependem desse apelido e têm que andar juntos se ele mudar de
novo: `scripts/conta-de-teste.mjs` (`APELIDO_DA_BARBEARIA`),
`supabase/manutencao/apagar-barbearia.sql` (`v_protegida`) e este arquivo. Uma
trava apontando para um apelido que não existe não protege nada — **e não
avisa que não protege.** As duas comparam pelo APELIDO, nunca pelo nome: o
nome já mudou três vezes e cada troca quebrava quem comparava por ele.

**Nunca criar conta pra testar.** Já sobraram várias `@mailinator.com` órfãs
assim — e uma delas chegou a virar uma SEGUNDA barbearia chamada "Gabriel
Teste", disputando o apelido público da verdadeira.

Correção do que este arquivo dizia antes: apagar conta **não** é impossível
nem exige a chave `service_role`. O SQL Editor do Supabase roda como
`postgres` e alcança `auth.users`. O que atrapalha é outra coisa — três chaves
`on delete restrict` (`itens_venda → produtos`, `agendamentos → servicos`,
`agendamentos → barbeiros`) travam o cascata no meio, então a limpeza tem que
ser feita na ordem certa. O roteiro está em
`supabase/manutencao/apagar-barbearia.sql`.

A regra continua de pé pelo motivo verdadeiro: é cirurgia manual num banco de
produção, com id colado à mão e sem desfazer. Não é o preço de "só queria
testar uma coisinha".

As credenciais moram em `.env.local` (fora do git), em `BARBOS_EMAIL_TESTE` e
`BARBOS_SENHA_TESTE`. Antes de testar:

```
npm run teste:conta
```

Ele entra, confere que o apelido da barbearia é `BARBOS` e **recusa
seguir** se não for. Se as variáveis estiverem vazias, ele diz o que preencher — peça
ao dono que preencha o arquivo, nunca a senha no chat.

## Comandos

```
npm run dev        desenvolvimento
npm run build      build de produção (roda o TypeScript)
npm run lint       eslint
npm run typecheck  tsc --noEmit (precisa de um build antes, pelos tipos gerados)
npm run teste:banco      regras da 0052 e da 0054, só contra o Supabase LOCAL
npm run whatsapp         confere a conta do WhatsApp na Meta (0054)
npm run teste:conta      confere a conta de teste (apelido BARBOS)
npm run supabase:verificar  quais migracoes ainda faltam
npm run patch:publicar   confere, publica ou corrige (--corrigir) um patch note
```

## Autenticação e dados (Supabase)

Login por **e-mail + senha**. A conta da **dona** é a barbearia:
`barbearias.id` **é** o `auth.users.id`, sem tabela de perfil no meio.

O **barbeiro** pode ter a conta dele (0052): `barbeiros.user_id` aponta para o
login. Por isso `id = auth.uid()` vale só para a dona. Em política e função
nova, usar `barbearia_dona()` (só ela) ou `barbearia_da_sessao()` (ela ou o
barbeiro). Ver "Conta do barbeiro — migrações 0052 e 0053".

```
proxy.ts                    renova sessão e barra rota privada
lib/supabase/config.ts      leitura das env vars, em um lugar só
lib/supabase/cliente.ts     cliente do navegador
lib/supabase/servidor.ts    cliente do servidor (por requisição — nunca em módulo)
lib/conta.ts                a barbearia da sessão
app/(sistema)/agenda/acoes.ts  escrita de configuracao e de servicos
app/entrar/                 login + server actions (entrar, sair)
app/cadastrar/              criação de conta com confirmação por e-mail
app/auth/confirmar/         callback do link de confirmação
supabase/migracoes/         SQL versionado
supabase/modelos-email/     modelo de e-mail recomendado (ver LEIA.md)
```

**Confirmação de e-mail — os dois formatos de link.** O callback aceita
`token_hash` (funciona em qualquer aparelho) e `code` (PKCE, só no mesmo
navegador). Tratar os dois evita o caso de suporte mais comum: cadastro no
computador, e-mail aberto no celular. Nunca remover um dos dois ramos.

**Cadastro não revela quem já tem conta.** Com confirmação de e-mail ligada, o
Supabase devolve sucesso com `identities` vazio para e-mail já cadastrado — de
propósito. A tela responde igual nos dois casos. Não "melhorar" isso mostrando
"e-mail já existe": vira enumeração de usuários.

### Laço de redirecionamento — as duas causas que já aconteceram

O `proxy.ts` já produziu `ERR_TOO_MANY_REDIRECTS` duas vezes. As defesas estão
marcadas no arquivo com `// LAÇO:`. **Nenhuma das duas pode ser removida.**

1. **Falha de transporte não é "deslogado".** A interceptação de HTTPS por
   antivírus é intermitente: uma chamada falha, a próxima passa. Tratar a falha
   como sessão ausente produz `/agenda → /entrar → /agenda → …`. Quando o
   `getUser()` *lança*, o proxy deixa passar sem redirecionar — não vaza nada,
   porque quem isola é o RLS, e sem sessão a página abre vazia.

2. **Redirecionamento precisa herdar os cookies renovados.** O `getUser()` gira
   o token, e o token antigo morre na hora. Os cookies novos são escritos na
   resposta do `NextResponse.next()`; um `NextResponse.redirect()` novo os joga
   fora, o navegador fica com o token morto e é barrado de novo:
   `/entrar → /agenda → /entrar → …`. Todo redirecionamento passa por
   `herdarCookies()`.

Além disso: cookie de sessão presente + usuário ausente = cookie inválido, e o
proxy **apaga** os `sb-*-auth-token` (inclusive os partidos em `.0`, `.1`) ao
mandar pro login. Sem isso um cookie quebrado repete a viagem para sempre.

**Rota `/api/` não é redirecionada** — devolve `401` em JSON. Redirecionar faz
o `fetch` seguir o 307, receber o HTML do login com status 200, e o `.json()`
estourar como `Unexpected token '<'` na cara do usuário. Ver `comoJson()` em
`lib/agenda/api.ts`, que fecha o mesmo buraco do lado do navegador.

**Regras:**

- `getUser()`, nunca `getSession()`, para decidir se alguém está logado.
  `getSession()` confia no cookie sem validar com o servidor.
- O cliente de servidor é criado **por requisição**. Guardar em variável de
  módulo vaza a sessão de um usuário para outro.
- **Nunca filtrar por dono na query.** Quem isola é o RLS do banco.
  Filtro na aplicação é conveniência; RLS é a barreira.
- A chave `anon` é pública por design — ela vai no navegador. O que protege os
  dados é o RLS. A chave `service_role` **nunca** entra neste projeto, e nunca
  numa variável com prefixo `NEXT_PUBLIC_`.
- Preço de serviço é copiado para `agendamentos.preco_centavos` no momento do
  agendamento. Reajuste de tabela não pode reescrever o histórico.
- Mensagem de erro de login diz o que houve e o que fazer, em português, sem
  código de erro. Ver `mensagemDeErro()` em `app/entrar/acoes.ts`.

**Banco:** `0001_barbearias.sql` (contas), `0002_agendamentos.sql` (a agenda),
`0003_servicos_e_configuracao.sql` (cardápio e configuração),
`0004_produtos.sql` (estoque), `0005_loja.sql` (apelido público + as duas
views da vitrine) e `0006_sem_sobreposicao.sql` (a trava de horário). Não há
mais dado mockado no sistema.

**Número de migração é único.** Já houve duas `0004` ao mesmo tempo (produtos e
loja) — a da loja virou `0005`. Antes de criar uma, olhe a pasta.

**Serviços são uma tabela, não um enum.** A 0003 converteu: o enum
`servico_barbearia` foi apagado e `agendamentos.servico_id` aponta pra
`servicos`. Nome, valor, duração e cor são do dono, não do código. O que ficou
em `lib/agenda/tipos.ts` é só a **paleta** — os seis nomes de cor com par
claro/escuro medido. Serviço novo escolhe um desses nomes; hex no banco seria
cor que não sabe virar tema escuro.

**Preço é copiado para o agendamento** (`agendamentos.preco_centavos`) no
momento da marcação. Reajuste de tabela não pode reescrever quanto o cliente
pagou mês passado. Linha antiga sem cópia cai no preço atual do serviço — é
remendo de migração, não o caminho normal.

**Serviço não se apaga, se desativa.** A chave estrangeira é `on delete
restrict` de propósito: apagar um serviço agendado levaria junto o histórico.
`ativo = false` tira da legenda e do filtro sem mexer no passado. O índice
único de nome é parcial (`where ativo`), então dá pra reaproveitar o nome de um
serviço aposentado.

**Configuração da agenda** (`configuracao_agenda`) é uma linha por barbearia —
a chave primária É o `barbearia_id`, mesmo desenho de `barbearias`. Guarda dias
de atendimento (0 = domingo, mesma numeração de JS e do FullCalendar) e o
horário de abrir e fechar. Dia fechado aparece sombreado **e hachurado** no
calendário: nunca só o cinza.

**O "intervalo" do dono é a duração do serviço** (`servicos.duracao_min`), não
um campo separado de folga entre atendimentos. É o que define o fim do evento
no calendário. Se um dia entrar folga de limpeza entre clientes, ela é outra
coisa e precisa de outro nome na tela — dois "intervalos" confundem.

## Horário não pisa em horário

**Uma cadeira, um cliente por vez.** Um corte das 9h às 10h bloqueia 9h30 —
não só 9h em ponto.

Quem garante isso é a restrição `agendamento_sem_sobreposicao` (migração
0006): um `exclude using gist` sobre `barbearia_id` e a coluna gerada
`periodo`. Ela resiste a duas pessoas marcando no mesmo segundo; validação em
JavaScript não. `lib/agenda/conflitos.ts` faz o mesmo teste no navegador, mas
é só conveniência — as duas precisam concordar.

**Fim é exclusivo (`[)`).** 9h–10h e 10h–11h **não** conflitam. Sem isso, todo
horário emendado seria recusado, que é o contrário do que uma barbearia cheia
precisa.

**Cancelado libera o horário; "não compareceu" não.** O cliente furou, mas a
cadeira ficou ocupada esperando, e o histórico precisa continuar mostrando
isso. Por isso o `where (estado <> 'cancelado')` na restrição.

**Editar um agendamento RECOPIA preço e duração do serviço escolhido.** Não
contradiz o congelamento: o congelamento protege o histórico de um reajuste de
tabela feito depois, enquanto a edição é a dona reabrindo o agendamento e
dizendo o que ele é. Trocar de Cabelo para Cabelo + Barba sem recopiar deixaria
a agenda desenhando 30 minutos para um serviço de 50 — e a trava de
sobreposição calculando o intervalo errado.

**A duração fica em `agendamentos.duracao_min`, copiada no ato** — nunca lida
de `servicos` na hora de comparar. Mudar "Cabelo" de 30 para 60 minutos faria
todo horário passado esticar e inventar conflitos que nunca existiram. Mesma
regra do preço.

A antiga `unique (barbearia_id, data, horario)` saiu: só pegava o mesmo minuto,
e sem `where` recusava remarcar um horário que tinha sido cancelado.

**`data` e `horario` são colunas separadas, sem fuso.** A barbearia atende num
endereço só e o que vale é o relógio da parede. Um `timestamptz` faria "14:00"
virar outra coisa no horário de verão. Não "melhorar" isso para timestamptz sem
antes resolver o caso de rede com fusos diferentes.

O esquema pensado para clientes e produtos está em `supabase/rascunhos/` —
**não aplicado** (ver `supabase/rascunhos/LEIA.md`).

## Ambiente Windows — antivírus e TLS

O `.npmrc` do projeto define `node-options=--use-system-ca`. **Não remover.**

Antivírus com varredura de HTTPS (Norton, Kaspersky, ESET) interceptam a
conexão e reassinam os certificados com uma CA própria. O Windows confia
nela; o Node, que carrega a própria lista embutida, não — e toda chamada ao
Supabase morre com `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, aparecendo na aplicação
como um genérico `fetch failed`.

A flag manda o Node usar o armazenamento de certificados do Windows. **Continua
validando TLS** — só muda de onde vem a lista de autoridades confiáveis.

Consequências práticas:

- Rode os comandos **pelo npm** (`npm run dev`, `npm run supabase:verificar`).
  Chamar `node script.mjs` direto pula o `.npmrc` e pode falhar.
- A interceptação é **intermitente**: funciona numa hora e falha na outra.
  "Funcionou aqui" não descarta a hipótese.
- **NUNCA** usar `NODE_TLS_REJECT_UNAUTHORIZED=0`. Desliga a verificação
  inteira e transforma qualquer rede hostil em ataque de intermediário. Se a
  flag do sistema não bastar, o caminho é `NODE_EXTRA_CA_CERTS` apontando para
  o certificado da CA — nunca desligar a checagem.

### Dois erros de TLS parecidos, com causas opostas

`--use-system-ca` resolve UM deles. Confundir os dois custa meia hora.

| Sintoma | Causa | Conserto |
|---|---|---|
| `UNABLE_TO_VERIFY_LEAF_SIGNATURE` no REST/Auth (`*.supabase.co`) | antivírus reassinando | `--use-system-ca` (já no `.npmrc`) |
| `self-signed certificate in certificate chain` no Postgres (`*.pooler.supabase.com:5432`) | CA privada da própria Supabase | `NODE_EXTRA_CA_CERTS` com a raiz da Supabase |

O segundo **não é o antivírus** e `--use-system-ca` não resolve, porque a CA
não está no Windows: o pooler apresenta um certificado emitido por
`Supabase Intermediate 2021 CA`, assinado por `Supabase Root 2021 CA` — uma
autoridade privada que a Supabase distribui à parte. Para confirmar antes de
chutar:

```sh
openssl s_client -connect aws-0-sa-east-1.pooler.supabase.com:5432 \
  -starttls postgres </dev/null 2>/dev/null | grep -E "^(subject|issuer)"
```

A raiz baixa de `https://supabase-downloads.s3.amazonaws.com/prod/ssl/prod-ca-2021.crt`
(ou Settings → Database → SSL Configuration). Com ela em `NODE_EXTRA_CA_CERTS`
a validação continua **ligada** — só passa a conhecer mais uma autoridade.

A conexão DIRETA (`db.<ref>.supabase.co`) não substitui o pooler: no plano
free ela resolve só para IPv6, e numa rede sem IPv6 o TCP nem sai.

## Formulário: o `Campo` faz a amarração

`Campo` (`components/ui/campo.tsx`) passa `id`, `aria-describedby` e
`aria-invalid` para o controle por contexto — `Input`, `Textarea`, `Select`,
`Checkbox` e `Switch` se acham sozinhos lá dentro. Fazer isso na mão é erro
silencioso: a tela parece certa e o leitor de tela anuncia "campo de edição"
sem dizer qual.

**Marcamos o opcional, não o obrigatório.** Quase tudo é obrigatório aqui;
asterisco em tudo é ruído, e asterisco sozinho comunica por símbolo e cor.

**Escolha tem a linha inteira como alvo, não a caixinha.** `Opcao` dá 44px de
altura e rótulo clicável; a caixa desenhada tem 20px mas o alvo real é 44px
(pseudo-elemento `before:`). Medido: 18px em qualquer direção ainda acerta.

**`Switch` aplica na hora; `Checkbox` marca escolha que salva depois.** Chave
dentro de formulário com botão "Salvar" mente sobre quando a coisa acontece.

## A loja é aberta — e por que isso muda o desenho

`/loja/<slug>` abre **sem sessão**: é o destino do QR code do balcão, e quem
aponta a câmera é cliente da barbearia, não dono dela. Três consequências que
não podem ser desfeitas por engano:

**Quem diz de qual barbearia é a loja é a URL, não o cookie.** Por isso
`barbearias.slug` existe. O slug **não muda quando o nome muda** — o QR code
já foi impresso e colado na parede.

**Rota aberta ≠ rota de entrada.** O `proxy.ts` tem duas listas: `ROTAS_ABERTAS`
(não exigem sessão) e `ROTAS_DE_ENTRADA` (quem já está logado é mandado pra
agenda). `/loja` está só na primeira; pôr na segunda expulsaria a dona da
própria loja.

**Sem sessão não há navegação nenhuma.** Nem sidebar, nem hamburguer — ver
`rotasVisiveis()` em `components/navegacao/rotas.ts`. Isso é conveniência de
tela, **não** é a barreira: quem barra rota é o proxy, quem barra dado é o RLS.

**Toda leitura pública passa por view, nunca pela tabela.** `public.lojas`
(id, slug, nome) e `public.loja_produtos` (id, barbearia_id, nome, preço,
disponível) são as únicas portas abertas. Trocar por `from("barbearias")` ou
`from("produtos")` faz a loja parar de abrir sem sessão — e abrir as tabelas ao
público entregaria telefone, lista de contas e o estoque inteiro.

**A vitrine mostra Mercearia e Produtos de Salão** — este último desde a
migração 0008, quando a barbearia passou a vender pomada e lâmina no balcão.
O que decide não é mais o tipo sozinho: entra na prateleira o item com preço
diferente de zero e pelo menos uma unidade. Salão sem preço continua sendo
insumo do barbeiro e fica só no estoque.

**Os nomes da agenda do dia são públicos — e isso foi escolhido, não
esquecido.** O seletor "Lançar em" do modal de compra existe para a venda cair
no atendimento certo, e a lista sai de `clientes_do_dia_loja`. A 0009 escondia
`cliente_nome` de quem não fosse a dona; a **0010 abriu para todo mundo**, a
pedido do Gabriel, depois de o efeito estar posto na mesa: `/loja/<slug>` abre
sem sessão, então o nome e o horário de quem tem hora marcada hoje ficam
visíveis a qualquer um com o link.

Duas coisas seguem valendo, e não são detalhe:

- **Só o dia corrente sai.** `p_data` vem de quem chama; ontem e amanhã
  continuam fechados. Não amplie isso sem perguntar.
- **Voltar atrás é barato.** O corpo da função na 0009 é a versão que
  mascarava — rodar aquele bloco de novo desfaz a 0010.

Se um dia isso virar opção da dona, o lugar é uma coluna em `barbearias`
(`loja_mostra_nomes`), lida dentro da função — não um `if` na tela, que
qualquer um contorna abrindo a resposta da RPC no navegador.

**Quantidade não vai pra vitrine.** A view expõe `disponivel` (booleano), não
`caixas`/`unidades`. Dois motivos: quanto tem em estoque é informação de
negócio, e o número seria mentira — uma caixa tem N unidades e o sistema ainda
não sabe quanto é N. Quando `unidades_por_caixa` existir, dá pra mostrar
quantidade de verdade.

Loja fechada (`loja_ativa = false`) some da view, então dá 404 igual a loja
inexistente. É de propósito: distinguir as duas entregaria quem tem conta.

## Ação de servidor nunca estoura

Toda ação em `app/(sistema)/agenda/acoes.ts` passa por `protegido()`. Sem essa
casca, uma exceção (o `getUser()` não alcançar o Supabase, por exemplo) sobe
como promessa rejeitada: o `useMutation` cai no `onError` genérico e o erro
cru **não aparece em lugar nenhum** — nem no log do servidor, nem no console do
navegador. Exceção vira `Resultado`, e o original vai pro `console.error`.

Do outro lado, o `onError` do cliente também registra o erro cru. Chegar lá
significa que a REQUISIÇÃO não completou — rede caída, ou o servidor recompilou
e o identificador da ação que aquela aba carregou não existe mais. O segundo
caso é rotineiro em desenvolvimento e a saída é recarregar, então a mensagem
diz isso em vez de mandar "tentar de novo" para sempre.

## Erros: traduzir para o usuário, registrar o original

Toda ação que fala com serviço externo grava o erro cru com `console.error`
antes de devolver a mensagem traduzida. Sem isso, "deu erro no cadastro" vira
adivinhação — foi exatamente o que aconteceu com o caso do TLS acima.

Mensagem de usuário não acusa o que não sabe: falha de transporte vira
"não consegui falar com o servidor de contas", nunca "verifique sua internet"
— o problema pode ser o servidor, o DNS, ou o antivírus da máquina.

## Recuperar senha: três telas e uma marca de procedência

```
/recuperar-senha   pede o e-mail        →  resetPasswordForEmail
   ↓ (e-mail)
/auth/confirmar    token vira sessão    →  grava o cookie de procedência
   ↓
/redefinir-senha   duas senhas iguais   →  updateUser + derruba outras sessões
```

**A resposta do pedido é a mesma existindo ou não a conta.** "Se existe uma
conta nesse e-mail, o link saiu." Distinguir transformaria o formulário numa
máquina de descobrir quem é cliente do BARBOS — e a lista de barbearias
cadastradas é exatamente o que um concorrente compraria. Mesma regra do
cadastro.

**Ter sessão NÃO basta para trocar a senha.** Depois do `verifyOtp` a pessoa
fica com uma sessão completa, igual à de quem entrou com senha. Se a tela
exigisse só isso, ela abriria para qualquer um que sentasse no computador do
balcão com a sessão do dia ainda viva — trocar a senha sem saber a antiga e
trancar o dono do lado de fora. E aqui isso não é hipótese: a equipe inteira
entra com o mesmo e-mail e senha da barbearia.

Por isso `/auth/confirmar` grava um cookie `httpOnly` de 15 minutos dizendo
"esta sessão veio do e-mail", e `/redefinir-senha` exige sessão **E** o
cookie. Ele não é segredo nem segundo fator — quem o tem já tem a sessão. É
uma declaração de PROCEDÊNCIA. Some assim que a senha troca, senão a janela
ficaria aberta para trocar de novo sem link novo. Mora em
`lib/auth/recuperacao.ts`.

**`/auth` está em `ROTAS_ABERTAS` e NÃO em `ROTAS_DE_ENTRADA`, e isso é
essencial.** Enquanto esteve na lista de entrada, quem já estava logado e
clicava no link de recuperação era mandado para `/agenda` antes de o token ser
consumido: o fluxo morria sem mensagem nenhuma. Na barbearia esse é o caso
comum, não o raro.

**`?proximo=` no `redirectTo` é o que salva o formato PKCE.** O link com
`?code=` não carrega o tipo do token, então sem ele `/auth/confirmar` não
saberia que aquela sessão veio de uma recuperação. O valor é conferido como
caminho interno — sem isso, o link do e-mail viraria redirecionamento aberto,
e mandar a vítima para um site qualquer logo depois de ela confiar num e-mail
"do BARBOS" é phishing pronto.

**Trocar a senha derruba as outras sessões** (`signOut({ scope: "others" })`).
Quem chega ali ou esqueceu a senha ou desconfia que vazou; nos dois casos uma
sessão aberta noutro aparelho continuaria valendo. `others` e não `global`: a
aba atual fica de pé, senão a pessoa trocaria a senha e cairia no login no
mesmo segundo. Se esse `signOut` falhar, **não** é erro na tela — a senha já
mudou; vai para o log.

`SENHA_MINIMA` mora em `lib/auth/senha.ts`, não dentro das ações: cadastro e
redefinição precisam do mesmo número, e duas telas o mostram escrito. Número
repetido em arquivos diferentes diverge no primeiro ajuste, e aí a tela promete
um mínimo e o servidor cobra outro.

**Editar o modelo de e-mail exige SMTP próprio.** O Supabase deixa os campos
em modo de leitura sem isso ("Set up custom SMTP to edit templates"), então os
arquivos em `supabase/modelos-email/` são o alvo, não o passo de hoje. Sem
eles o fluxo funciona, mas o link só abre **no mesmo navegador** em que foi
pedido — e quem esqueceu a senha é justamente quem pede no computador e lê o
e-mail no celular. O remetente padrão também tem limite baixo por hora e cai
em spam; para produção de verdade esse é o problema maior.

**Por isso `/auth/confirmar` reconhece recuperação por TRÊS caminhos**, e não
por um: `type=recovery` (só com o modelo editado), `?proximo=` no `redirectTo`,
e o cookie `barbos-pediu-recuperacao` gravado ao pedir o link. O terceiro
existe porque o formato PKCE não carrega o tipo do token e o segundo depende
de o Supabase preservar a query string do `redirect_to`. Sem ele, um `code`
pelado mandaria a pessoa para a agenda sem erro e sem trocar a senha —
recurso que falha em silêncio é pior que recurso que falha com estardalhaço.

Esse cookie é gravado **mesmo para e-mail sem conta**, de propósito: um cookie
que só aparecesse para endereço cadastrado devolveria pela porta dos fundos a
resposta que o formulário se recusa a dar.

## Confirmação de e-mail: ligada ou desligada

`app/cadastrar/acoes.ts` funciona nos dois modos e **não deve ser simplificado
para um só**:

- **Desligada** (`Confirm email` off no painel) — o Supabase devolve
  `data.session` preenchido. A ação redireciona direto pra `/agenda`.
- **Ligada** — não vem sessão. A tela vira "confirme seu e-mail", e o link
  cai em `app/auth/confirmar/`.

O que decide é `data.session`, não uma constante no código: assim virar a chave
no painel do Supabase não exige mexer no app.

**Antes de ir pra produção, religue a confirmação.** Sem ela qualquer pessoa
cria conta com o e-mail de outra, e a recuperação de senha — que manda link pro
e-mail cadastrado — passa a ser um caminho de invasão de conta.

## Excluir produto: o que já vendeu não sai

A tabela do Estoque tem coluna **Ações** com o botão de excluir. Dois toques:
o botão abre uma confirmação que NOMEIA o produto, a prateleira, as unidades e
o preço — "tem certeza?" sozinho não dá o que conferir.

**`itens_venda.produto_id` é `on delete restrict` (0007), e o banco recusa com
23503.** Não é limitação a contornar. O item da venda guarda nome e preço
congelados, mas continua apontando para o produto, e é essa ligação que faz a
rosca "Produtos vendidos" e o filtro por produto do dashboard funcionarem.
Cascata reescreveria o faturamento do mês passado; deixar órfão quebraria os
dois relatórios.

A recusa vira instrução: **para tirar da loja o que já vendeu, zere as
unidades** — a vitrine só mostra produto com preço e pelo menos uma unidade.
Quando a exclusão é recusada, o modal **fica aberto** com o erro: fechar a
janela levaria a instrução junto.

A confirmação mora no `Estoque`, não na `TabelaProdutos`. As duas prateleiras
são o mesmo componente, e um modal em cada significaria dois estados de
"apagando" de pé ao mesmo tempo.

O botão da linha é `ghost`, não `destructive`: um botão vermelho por linha
transformaria a tabela inteira num alerta, e o que ela mostra é estoque
normal. O vermelho aparece na confirmação, onde a decisão acontece.

## A comanda

Concluir um atendimento não fecha nada direto: abre a **comanda**, com o
serviço, o que o cliente consumiu e o total. Só o botão de dentro conclui.

O toque a mais é o recurso, não o custo. É ali que o barbeiro diz o valor em
voz alta para o cliente, e é assim que o refrigerante deixa de ser esquecido.

**De onde vem cada número.** O serviço é `agendamentos.preco_centavos`; o
consumo são as compras da loja lançadas naquele agendamento
(`vendas.agendamento_id`, migração 0009), lidas por
`listarItensDoAgendamento`. Os dois lados carregam preço congelado, então a
comanda de ontem continua batendo depois de qualquer reajuste.

**A soma mora em `totalDaComanda()`, em `lib/agenda/tipos.ts`** — não dentro
do componente. O dashboard vai precisar da mesma conta, e duas somas em
lugares diferentes é como o total da tela e o do relatório passam a discordar
sem ninguém notar. Quando o dashboard chegar, ele importa esta função.

**Uma linha por lançamento — iguais NÃO são somados.** Dois refrigerantes
pedidos em momentos diferentes aparecem em duas linhas, como na comanda de
papel, onde cada item é escrito quando é consumido. Juntar deixaria a lista
mais curta e tiraria a identidade de cada linha, e sem ela a edição do consumo
não saberia qual das compras o barbeiro quis mexer.

**Editar o consumo é rascunho até o "Salvar".** O bloco Consumo do modal de
editar mexe numa cópia; quem grava é `ajustar_comanda` (migração 0011), numa
chamada só. Dois motivos, e nenhum é preferência: o modal promete "Cancelar",
e se cada toque no `+` já baixasse estoque, cancelar não cancelaria nada; e
cada linha mexe em `produtos.unidades`, então uma sequência de chamadas que
falha no meio deixaria o estoque contando unidade que ninguém tirou da
prateleira. A RPC aplica tudo ou nada — erro lá dentro é `raise`, não
`return`, porque `return` no meio do laço já teria gravado o que passou.

**O estoque muda no Salvar; o CAIXA muda no Concluir.** São dois momentos
diferentes e a tela diz os dois, porque quem lança o refrigerante, olha o
dashboard e não vê o dinheiro acha que o lançamento se perdeu. A venda fica
gravada e fora do balanço até o atendimento concluir — ver `vendas_no_caixa`
em **Dashboard**.

Uma junta que NÃO é atômica: salvar o agendamento e salvar o consumo são duas
chamadas. Se a segunda falhar, a primeira ficou. A mensagem diz isso com
todas as letras ("O agendamento foi salvo, mas o consumo não…") em vez de um
"não consegui salvar" que faria a pessoa refazer o que já está no banco.

**O valor do serviço se edita na comanda.** O barbeiro dá desconto no
balcão, e o caixa tem que mostrar o que entrou. Tocar no valor abre o
campo (Enter/OK confirma, Esc volta); a linha diz "Era R$ 45,00 ·
desconto de R$ 10,00" por escrito. O valor cobrado SOBRESCREVE
`agendamentos.preco_centavos` — a coluna que o dashboard já soma, sem
segundo número para discordar — e só é gravado no Concluir, junto com o
estado, num `update` só (`concluirPelaComanda`). Fechar sem concluir não
muda nada. O reajuste do horário fixo (0051) só alcança `agendado` e
`confirmado`, então não desfaz o desconto de um atendimento concluído.

**Sem consumo carregado, o botão não some.** Enquanto a lista não chega, o
botão diz "Somando…" e fica desabilitado: um total que pula de R$ 30 para
R$ 38 depois de lido em voz alta é pior que um total que ainda não apareceu.
Se a leitura falhar, um aviso aparece e o atendimento pode ser concluído assim
mesmo — o corte aconteceu, e travar o fim do expediente por causa de uma
consulta é pior que a comanda incompleta.

## Dashboard

Três leituras, em ordem de urgência: **quanto entrou este mês** (os cartões),
**de onde veio** (as duas roscas), **como este mês se compara** (mês a mês).

**A regra do que entra na conta mora no banco e é a única cópia dela:**

- serviço conta quando o agendamento está `concluido` — foi atendido e pago;
- loja conta quando a venda está na view **`vendas_no_caixa` (0026)**.

`vendas_no_caixa` são as vendas `confirmada` que, além disso, ou são
**avulsas** (`agendamento_id` nulo — o balcão, o QR de quem só levou o
refrigerante) ou estão penduradas num agendamento **`concluido`**. Lançar um
produto na comanda não é receita ainda: vira receita no toque em Concluir.

**Por que view derivada e não um status `'pendente'` gravado.** Status gravado
desanda. Basta concluir sem querer e voltar o estado para `agendado` que a
venda fica `confirmada` para sempre, contando um dinheiro que a agenda diz que
não entrou — e ninguém percebe, porque o número está certo em uma tela e
errado na outra. Com a view existe uma fonte da verdade só: o estado do
agendamento. Concluir passa a contar, desconcluir para de contar, e não há o
que ficar fora de sincronia porque não há nada duplicado.

`resumo_dashboard` soma vendas em SEIS lugares (cartão, rosca de produtos,
série de meses, e as variantes com filtro de produto). A view existe para que
a regra não seja escrita seis vezes — é assim que se descobre, meses depois,
que uma das cópias não foi atualizada junto.

O MÊS da venda continua sendo o de `criado_em`, não o da conclusão: concluir
hoje um atendimento de ontem faz o número de ONTEM crescer, e é o certo — o
refrigerante saiu ontem.

### Os filtros: o que está marcado manda

**Um lado só desaparece quando o OUTRO foi marcado sozinho.**

| Marcou | Serviços | Loja |
|---|---|---|
| **Serviço**, produto limpo | filtra | **zera** |
| **Produto**, serviço limpo | **zera** | filtra |
| **Serviço E produto** | filtra | filtra |
| **Só loja** | **zera** | filtra |
| **Barbeiro** | filtra | filtra |
| nada | tudo | tudo |

**Serviço e produto são DE ONDE O DINHEIRO VEM** — a cadeira ou a prateleira.
Quem marca só ENERGETICO está perguntando quanto o energético rendeu, não isso
mais, de brinde, quanto renderam os cortes.

Mas marcar os DOIS não é contradição, é pedido duplo: "quanto rendeu
CABELO + BARBA e quanto rendeu o ENERGETICO". A 0028 e a 0029, cada uma certa
sozinha, somadas proibiram esse pedido e devolviam zero nos dois cartões — a
**0030** conserta. O erro tinha sido ler "marquei serviço" como "só quero
serviço"; o que a marca diz é "quero ESTE serviço", e quem dispensa a loja é a
ausência de marca do outro lado.

**Barbeiro é a exceção porque não é origem de dinheiro, é PESSOA.** O corte e
o refrigerante passam os dois pela mão dela, então recortar por barbeiro é
perguntar "quanto o Bruno movimentou" — as duas metades, filtradas. É o único
filtro que não zera nada.

Isso chegou em três passos, e vale saber a ordem para não reintroduzir um dos
estados antigos: 0027 fez o filtro de serviço alcançar a loja; **0028** o
transformou em "só a cadeira"; **0029** fez o produto zerar os serviços. O
lado dos serviços sai do recorte por dois caminhos hoje, e os quatro lugares
que precisam concordar leem `v_sem_servicos` — pelo mesmo motivo que a loja
lê `venda_no_recorte`.

Quem decide se uma venda cai no recorte de barbeiro é `venda_no_recorte`
(0028), única cópia dessa regra. Com filtro de barbeiro **a compra avulsa sai
do recorte** — ela não tem barbeiro para casar. Está escrito no painel Loja
do diálogo, junto com a regra do serviço.

**Sobra UMA contradição de verdade: "só loja" + serviço marcado.** Aí não é
pedido duplo, é ordem contrária — a caixa manda esconder os serviços e a marca
manda mostrar aqueles serviços. O recorte volta zerado e o rodapé do diálogo
avisa. O aviso mora no rodapé porque as duas escolhas ficam em seções
diferentes: ninguém vê as duas ao mesmo tempo.

**Duas coisas aqui já foram bug, e as duas por repetição.** A condição do
barbeiro estava escrita à mão em CINCO lugares (receita da loja com e sem
filtro de produto, a rosca de produtos, e os dois mesmos casos dentro da série
de meses), e a do serviço não foi para nenhum: filtrar por serviço deixava o
cartão LOJA inteiro, e o TOTAL somava duas metades de recortes diferentes.
Virou função por isso — o próximo filtro que mexer na loja muda um lugar, não
cinco.

### Registro manual do dia (0040)

Há barbearia que não quer agenda — quer o dashboard. O dono fecha o
expediente e anota: "o GABRIEL fez 5 cabelos, 4 barbas e 6 cabelo+barba; a
DAIANNE fez 3, 7 e 8; saíram 12 energéticos". O botão **Registro manual**,
no topo do dashboard, abre a mesa onde isso é digitado.

**Serviço manual NÃO é agendamento. Venda manual É venda.** Essa assimetria
é a decisão central, e ela não é arbitrária:

Gravar cada corte como um `agendamento` 'concluido' faria o dashboard
funcionar sem mudar uma linha — e foi descartado, porque vazaria para fora
do dashboard por três portas: `agendamentos` tem `unique (barbearia_id,
data, horario)` e a trava gist da 0015 (33 cortes precisariam de 33
horários inventados que não se sobrepõem, e a trava recusaria quase todos);
`cliente_nome` é `not null` (entrariam 33 clientes chamados "Registro
manual"); e `agenda_publica` monta os horários OCUPADOS a partir de
`agendamentos`, então os cortes inventados fechariam horários de verdade na
tela pública de quem usa as duas coisas.

Venda manual não tem nada disso: ela é uma venda. Entra em `vendas` e
`itens_venda`, baixa o estoque e `vendas_no_caixa` a enxerga de graça.
Inventar um segundo lugar para guardar venda criaria exatamente a
divergência que a 0026 existe para evitar.

**`servicos_no_caixa` é a irmã de `vendas_no_caixa`.** A contagem manual
mora em `registros_servico_manual`, e a view junta as duas origens no único
lugar que precisa enxergar as duas. O dashboard somava serviço em QUATRO
lugares; sem a view, a regra seria escrita quatro vezes — e é assim que, meses
depois, se descobre que uma das cópias não foi atualizada junto.

A view expande a contagem com `generate_series`, **uma linha por corte**, de
propósito: `count(*)` e `sum(preco_centavos)` continuam valendo sem mudar
nenhuma expressão de soma dentro da `resumo_dashboard`. Trinta linhas por dia
não é volume para Postgres nenhum.

**`data_caixa`.** Registrar na segunda o movimento do sábado jogaria o
dinheiro no dia da digitação, porque o dashboard datava a venda por
`criado_em`. Agora `vendas_no_caixa` publica `data_caixa` =
`coalesce(dia_manual, criado_em no fuso da barbearia)`, e os ONZE lugares
que convertiam o fuso à mão leem uma coluna.

**A venda passou a ter dono direto.** Até aqui a única forma de uma venda
ter barbeiro era estar pendurada num agendamento. `vendas.barbeiro_id` é o
dono direto, e `venda_no_recorte` ganhou um argumento para olhar os dois —
sem isso a venda manual sumiria do dashboard no instante em que alguém
filtrasse por barbeiro, que é justamente o que o dono faz depois de lançar
por barbeiro.

#### Duas regras da mesa

**O CONTADOR SOMA; O BANCO CORRIGE.** Até 19/12/2026 o campo era o total do
dia. A pedido do Gabriel virou contador: fica salvo ao fechar o modal, e
"Lançar" soma ao dia e zera. Para o banco vai sempre o TOTAL (lançado +
contador), porque a `registrar_dia_manual` substitui. Daí quatro cuidados:

- `lerRegistroManual` devolve erro quando falha, nunca "dia vazio": somar
  sobre um vazio falso apagaria o lançamento da manhã. Sem leitura, a mesa
  fica travada.
- Antes de gravar o dia é lido de novo. Mudou desde que a tela abriu (outro
  aparelho, ou resposta perdida na rede), nada é gravado e a pessoa confere.
- Só sobe o item que o contador mexeu; os outros não são reprecificados.
- Corrigir lançamento errado é o − abaixo de zero, até zerar o dia.

O contador mora no navegador (`lib/dashboard/contador-salvo.ts`), um por
conta, dia e barbeiro, e está em `/cookies` como necessário. Não passa de um
aparelho para outro. Contagem não lançada de outro barbeiro ou dia aparece em
"Falta lançar".

**Corte exige barbeiro; venda, não.** Corte sempre tem quem cortou. A
geladeira do balcão é da loja e entra como avulsa, igual à do QR —
lembrando que, com filtro de barbeiro ligado, venda de balcão fica de fora
do recorte (a mesma regra da 0028, escrita no painel Loja do diálogo).

**Estoque insuficiente BLOQUEIA.** Lançar 10 energéticos com 3 na prateleira
é recusado, nomeando o produto e o que há. Decisão do Gabriel em 03/11/2026,
contra as alternativas de zerar ou deixar negativo: estoque que mente em
silêncio só aparece semanas depois. A tela avisa antes, mas quem recusa é a
`registrar_dia_manual`, que lê o estoque com `for update` dentro da mesma
transação em que baixa — o número da tela pode estar velho, porque o QR da
loja vende sozinho enquanto o modal está aberto.

**Tudo ou nada.** Falta de estoque em qualquer produto aborta o bloco
inteiro, inclusive os serviços, que são processados antes. Meia gravação é
pior que nenhuma: o dono não teria como saber onde parou.

#### A ordem de subir

A 0040 é compatível com o código que está no ar: as colunas novas são
anuláveis, as views novas ninguém lê ainda, e a `resumo_dashboard` devolve
os mesmos números enquanto não houver lançamento manual. Então vale a regra
já escrita aqui: **migração primeiro, deploy depois.** A tela sem a migração
responde "Rode a migração 0040"; a migração sem a tela não muda nada.

### O recorte mora na URL, e a URL não é confiável

O filtro **não** é estado do componente. Ele é a busca do endereço:
`/dashboard?periodo=ano&ano=2025&barbeiros=<uuid>&loja=1`. `lib/dashboard/filtros.ts`
tem o par `filtroParaBusca` / `filtroDaBusca`, e o dashboard só LÊ, com
`useSearchParams`.

Virou URL porque quatro coisas que pareciam defeito eram a mesma falta:
recarregar devolvia o mês inteiro, o botão voltar saía da tela em vez de
desfazer o filtro, favoritar um recorte não dava, e mandar "olha o
faturamento do KADU em outubro" para o sócio exigia descrever os cliques —
o link não carregava escolha nenhuma.

**O padrão não escreve nada.** Mês corrente sem recorte = `/dashboard` limpo.
Só o que a pessoa escolheu aparece na barra, e quem olha a barra lê a escolha.

**Aplicar usa `window.history.pushState`, não `router.push`.** O App Router
intercepta o `pushState` (confirmado em `node_modules/next/dist/client/components/app-router.js`:
ele só repassa sem avisar o router quando o `state` tem `__NA`/`_N`, que são
as marcas internas dele) e o `useSearchParams` re-renderiza — sem visitar o
servidor. Com `router.push`, cada clique em "Aplicar filtros" faria a página
do servidor rodar `resumo_dashboard` enquanto o React Query já está buscando
a mesma coisa no navegador: duas idas ao banco para um número só. `push` e
não `replace` porque desfazer o filtro no botão voltar é metade da graça.

**`filtroDaBusca` nunca confia no que leu.** Id que não é uuid, data com
formato impossível e período inventado são descartados e caem no padrão; uuid
com lixo grudado é recusado INTEIRO, não aparado — aparar o prefixo válido
rodaria a consulta com um id que ninguém pediu e mostraria números de outro
serviço como se fossem os do recorte. Há teto de 60 ids por lista.

Isso não é zelo exagerado, é o que faltava: a rota `/api/dashboard` já
peneirava os uuids sozinha, mas a PÁGINA DO SERVIDOR agora chama
`obterResumoDashboard` com o que sair daqui, e `p_servico_ids uuid[]` derruba
a consulta inteira ao receber qualquer coisa que não seja uuid. Esse caminho
não tinha peneira nenhuma.

**O prefetch do servidor usa o recorte da URL**, e não mais o mês corrente
fixo. É o que faz um link filtrado chegar pronto, em vez de mostrar novembro
inteiro e trocar os valores um instante depois.

### A lista de atributos: o filtro inteiro numa linha

O rodapé do diálogo mostra uma ficha por atributo escolhido
(`ListaDeAtributos`). Clicar numa ficha tira aquele atributo — é a mesma ação
do checkbox lá dentro, só que alcançável sem procurar a seção.

Era o buraco do diálogo antigo: as escolhas ficam espalhadas por quatro
seções, **uma de cada vez na tela**, e não havia lugar nenhum que mostrasse as
quatro juntas. Quem marcava barbeiro, trocava para serviços e voltava não
tinha como conferir sem passear pelas abas.

**As fichas mostram o RASCUNHO, não o aplicado.** Elas dizem o que vai
acontecer quando a pessoa clicar em "Aplicar filtros"; a URL só muda nesse
clique.

**Acima de três fichas vem um `+N`**, que abre no hover E no clique: no
computador o hover é o jeito natural de espiar, e no celular ele não existe.
O clique também FIXA o painel, senão tirar uma ficha de dentro dele fecharia
tudo no primeiro movimento do mouse para fora. Esc e clique fora fecham, e o
Esc precisa de `stopPropagation` ou atravessa e fecha o modal inteiro junto.

**O período só vira ficha quando saiu do padrão.** Ficha que está sempre lá e
cujo botão de tirar não muda nada visível ensina a pessoa que as fichas não
fazem nada.

**O número no botão "Filtros" conta ATRIBUTOS, não grupos.** Contava grupos
antes — "serviços" valia 1 com cinco marcados. A partir do momento em que as
fichas aparecem lado a lado, badge "2" sobre uma lista de cinco fichas é um
dos dois mentindo. Mesma função (`atributosDoFiltro`) alimenta os dois.

Nada disso mexeu no banco: `resumo_dashboard` já recebe os ids em `uuid[]` e
casa com `= any(...)`, então vários serviços ou vários barbeiros marcados já
somavam desde a **0016**. A tabela de "o que está marcado manda", acima,
continua valendo igual.

**Uma chamada só para a tela inteira.** Cartões, roscas e a série de todos os
meses saem do mesmo resumo. Três requisições montariam a tela em pedaços, e
somar no navegador exigiria baixar o histórico a cada abertura — e ainda
erraria o mês das vendas, porque `criado_em` é `timestamptz` e o corte de mês
é o do relógio da barbearia (`FUSO_DA_BARBEARIA`), não o de Greenwich.

**As cores do gráfico são LIDAS do CSS, não copiadas.** O ApexCharts não
aceita `var(--serv-azul)`, então `useCoresDoGrafico()` lê os tokens do `:root`
em tempo de execução e relê a cada troca de tema. Repetir hexadecimal no
componente é como a paleta do gráfico começa a divergir da paleta da agenda no
primeiro ajuste.

**Gráfico é decoração; a lista é o dado.** Toda rosca vem com a lista ao lado,
e é ela que o leitor de tela lê — SVG de gráfico não se lê. Nenhum número pode
existir só dentro do desenho. Por isso o `<div>` do gráfico é `aria-hidden`.

**Rosca por quantidade, dinheiro ao lado.** A pergunta das duas pizzas é
demanda ("qual serviço sai mais"), e o serviço mais pedido nem sempre é o que
mais rende — mostrar as duas coisas na mesma linha é metade do que a tela tem
a dizer.

**Coluna para meses, não pizza.** Pizza responde "que fatia do todo"; a
pergunta aqui é "qual mês foi maior", que o olho compara por altura. Empilhada
em serviço e loja porque um mês pode crescer por dois motivos diferentes.

**Poucos meses = coluna estreita** (`larguraDaColuna`). Porcentagem com uma
categoria só vira um bloco atravessando a tela: grita e não compara com nada.

**Com um mês só, a tela diz que ainda não dá pra comparar.** "Mais forte",
"mais fraco" e "média" seriam o mesmo número três vezes — o que parece defeito
mesmo estando certo.

**A tela ocupa a largura toda:** sem `max-w`, sem `mx-auto`. Comparar blocos
vale mais aqui que a coluna estreita de leitura. O respiro lateral vem do
`<main>` do layout, que é margem e não caixa. (O `/patch-notes` também é
largura toda desde 10/11/2026 — ver "Patch notes".)

## Nenhum input do sistema aceita acento

Regra do projeto, não preferência de tela: til, circunflexo, agudo, grave e
trema **não passam em campo nenhum**. Quem aplica é `semAcento()`, e as outras
três funções de `lib/formato.ts` são construídas em cima dela — a regra mora
num lugar só, senão um campo novo nasce esquecendo dela.

| função | onde | o que faz |
|---|---|---|
| `sanitizarNome` | cliente, barbearia, barbeiro, produto | maiúscula, sem acento, sem pontuação |
| `sanitizarNomeDeItem` | nome de serviço | igual, mais `+ - & /` |
| `sanitizarTextoLivre` | observação, pesquisa | só tira o acento |

**O ç passa e vira Ç.** Não é acento, é outra letra, e "ACAO" no lugar de
"AÇÃO" perde a palavra. Consequência visível: "Pigmentação" grava
**"PIGMENTAÇAO"** — cedilha de pé, til caído. Se um dia o Ç tiver que cair
também, o lugar é `semAcento()` e só ele.

**Os quatro conectores `+ - & /` ficam no nome de serviço** porque são parte
do nome: o exemplo do próprio formulário é "CABELO + BARBA", e a regra literal
de "sem caractere especial" viraria "CABELO BARBA".

**Texto livre não vira maiúscula e mantém pontuação.** A observação é uma
frase ("corta baixo dos lados, deixa a franja"), e vírgula e ponto fazem parte
dela. Na pesquisa a regra ainda ajuda a achar: os nomes gravados também não
têm acento.

**Espaço duplo só colapsa no servidor** (`nomeParaBanco`,
`nomeDeItemParaBanco`, `textoLivreParaBanco`). A cada tecla isso tiraria o
espaço da mão de quem ainda está digitando.

**E o servidor SEMPRE refaz.** Ação de servidor é endereço HTTP público: o
campo é conveniência de quem digita, a barreira é lá. O vazio é conferido
DEPOIS de sanitizar — quem mandou só "###" enviou três caracteres e não sobrou
nenhum.

**A exceção: o modal de notificações do Painel Admin** (título, resumo,
texto, nome e texto das seções do patch note). Pedido do Gabriel em
10/11/2026, depois de ver "NOTIFICAÇOES" e "evoluÇao" na própria tela. Ali
nada é sanitizado, nem no campo nem na ação: é texto de LEITURA, escrito
por uma pessoa só, que não é comparado, buscado nem usado como nome. A
ação só tira o `
` e o caractere nulo e apara as pontas
(`comoEscrito`, em `app/(sistema)/admin/acoes.ts`). O campo de versão
também aceita qualquer tecla; quem cobra o formato 1.0 / 1.1 / 1.2.3 é a
validação e o `check` do banco.

## Navegação: toda tela é dinâmica, então toda tela tem `loading.tsx`

`/agenda`, `/estoque`, `/dashboard` e `/barbearia` são todas `ƒ` no build.
Cada clique espera DUAS idas ao Supabase antes de qualquer pixel mudar: o
`getUser()` do `proxy.ts` e a consulta do componente de servidor.

Sem `loading.tsx`, o navegador segura a tela **anterior** parada durante essa
espera — zero retorno. O barbeiro toca de novo achando que não pegou. Era
exatamente esse o sintoma de "sistema lento": não era o tempo, era o silêncio.

O `loading.tsx` resolve duas coisas de uma vez, e a segunda é a que quase
ninguém lembra: além do esqueleto imediato, ele é o que **permite o prefetch**
de rota dinâmica. Sem ele o `<Link>` não tem casca pra buscar adiantado, e o
prefetch não faz nada.

**O título vem escrito, não em cinza.** Ele é estático, o sistema já sabe qual
é antes de falar com o banco, e ver "Agenda" no instante do toque é o que diz
"peguei". Cinza no lugar do título esconderia o que já se tem. A exceção é o
subtítulo do dashboard, que diz o período escolhido — esse vira barra, porque
inventar um texto ali faria a linha TROCAR de conteúdo na chegada.

**O esqueleto tem a forma do que vai chegar.** Mesmas alturas, mesma grade,
mesma ordem de DOM (no celular o painel do dia vem antes do calendário nos
dois). Esqueleto genérico faz a tela pular quando o conteúdo entra.

**Cada link da navegação acende ao toque** (`useLinkStatus`, num componente
DENTRO do `<Link>` — o hook só responde ali). É o retorno do piscar entre o
toque e o esqueleto. Fica `aria-hidden`: quem usa leitor de tela já ouve o
`role="status"` do `loading.tsx`, e dois anúncios pra mesma espera atrapalham.

## Catálogo global de nomes: tentado e desfeito

A 0024 criou `nomes_de_servico` / `nomes_de_produto` — uma linha por nome no
banco inteiro, com `servicos.nome_id` apontando pra lá. A **0025 desfez**, a
pedido do Gabriel. As duas ficam na pasta: a 0024 chegou a rodar no banco, e
apagar o arquivo esconderia isso de quem replicar as migrações.

Se a ideia voltar, o que derrubou ela na prática foi o custo: compartilhar o
nome obriga a compartilhar a **grafia** (quem cadastra primeiro decide se é
"CABELO" ou "Cabelo" pra todo mundo), e tirar a coluna `nome` de verdade
exigiria reescrever sete funções do banco mais a camada TypeScript — em troca
de economizar alguns bytes de texto.

`normalizar_nome()` é função pura de texto (sem acento, minúsculo, espaços
colapsados) e serve pra qualquer comparação de nome. Este arquivo dizia que
ela sobreviveu à 0025, mas em 10/11/2026 ela **não existia** no banco de
produção (provavelmente sumiu na recriação do banco). A **0042** a recria
com o mesmo corpo, porque o `nome_atendido` dos agendamentos depende dela.

## Barbearia nova nasce com o cardápio vazio

Até a migração 0021 o gatilho `ao_criar_usuario` semeava Cabelo, Barba e
Cabelo + Barba com preço e duração inventados por nós. Isso veio da 0003, e era
**migração de dado**: os serviços saíram de um enum fixo no código e tinham que
continuar aparecendo pra quem já usava o sistema. Virou fato consumado para
conta nova sem nunca ter sido decidido como produto.

**A 0021 tirou.** O preço de um corte é a coisa mais particular de cada
barbearia: R$ 45,00 chutado por nós ou vira o preço errado no primeiro
agendamento, ou vira mais um item pra apagar antes de começar.

**O que continua nascendo pronto:** a linha em `barbearias` (com o apelido
público) e a linha em `configuracao_agenda` (horário padrão). Sem a
configuração o calendário não sabe quando a loja abre e a tela abre torta.
Horário padrão é palpite corrigível; preço não é.

**Cardápio vazio é a primeira tela de todo dono novo, então ela tem que ter
saída.** A `Legenda` sem serviço nenhum deixa de ser filtro e vira o convite
("Cadastrar serviço", abrindo a configuração) — um "Todos" sozinho filtrando
nada seria a primeira coisa que ele veria na vida. O modal de agendamento e a
tela pública já diziam o que falta; o aviso do link de agendamento online
agora também, porque conta nova não tem serviço **nem** equipe.

Se um dia o cardápio de exemplo voltar, que volte como ESCOLHA na tela de
cadastro ("começar com um cardápio de exemplo?"), nunca como fato consumado
dentro do gatilho.

## Excluir agendamento apaga; cancelar guarda

O botão de excluir mora no CORPO do modal de editar, nunca no rodapé: lá ele
ficaria encostado no "Cancelar", que ali significa "fechar sem salvar" e não
"desmarcar o cliente". Duas palavras parecidas com efeitos opostos, a um dedo
de distância.

**Dois toques.** O primeiro troca o bloco por um `Alerta` que diz quem, quando
e o que se perde; só o segundo apaga. Sem volta merece a pergunta.

**Excluir ≠ cancelar.** `estado = 'cancelado'` libera o horário e MANTÉM a
linha; excluir some com ela. Horário marcado por engano se exclui; cliente que
desmarcou se cancela — o mês que vem vai querer saber quantos desmarcaram, e o
registro apagado não conta isso. O texto na tela diz essa diferença, porque
quem está com pressa não vai adivinhar.

**O consumo lançado no atendimento SOME JUNTO, e o estoque volta.** Quem apaga
é a RPC `excluir_agendamento` (0026), não um `delete` na tabela: ela devolve as
unidades à prateleira, apaga as vendas e só então apaga o agendamento — tudo ou
nada, porque três escritas separadas deixariam o estoque contando unidade que
ninguém tirou da prateleira se a segunda falhasse. Excluir diz "isto nunca
deveria ter existido", e então o que foi lançado dentro também não existiu. Se
a compra foi mesmo paga, ela se lança de novo pela loja como avulsa — e o
aviso da confirmação diz isso, nomeando quantas unidades e quantos reais
voltam.

**Isto já foi o contrário, e era um bug.** `vendas.agendamento_id` era
`on delete set null`, sob o argumento de que "o dinheiro entrou". Só que venda
com `agendamento_id` nulo é exatamente como uma compra AVULSA se parece: a
venda de um agendamento apagado virava, sozinha, receita de balcão. A coluna é
`on delete cascade` desde a 0026 — não como caminho normal (a RPC apaga as
vendas antes), mas como rede de baixo para quem apagar a linha direto no painel
do Supabase.

Excluir invalida `chaves.dashboard.todas` **e** `chaves.estoque.todas`: o
balanço não pode continuar somando um atendimento que não existe mais, e a tela
de Estoque não pode continuar escondendo a unidade que acabou de voltar.

## Link de agendamento: o fixo e os convites

São dois, e a diferença é o ponto.

**O link do apelido** (`/agendar/BARBOS`) não é gerado nem expira. Ele existe
desde que a barbearia tem apelido, e é o que vai no QR code colado na parede.
**Continua aberto para sempre**, aconteça o que acontecer com os convites —
papel impresso não se atualiza, e quebrar o que está na parede para fazer
valer um convite de cinco vagas seria trocar um problema por outro maior.

**Os convites** (`convites_agendamento`, migração 0033) são links com prazo
e/ou limite, no formato do convite de servidor do Discord. Código de oito
caracteres sorteado pelo banco, sem vogal e sem `0 1 l` — ele vai ser ditado
em voz alta no balcão.

**A resolução começa SEMPRE pelo apelido.** Só quando a chave não é apelido de
ninguém é que ela é tratada como código. É isso que garante a promessa acima
mesmo se um sorteio um dia coincidir com um apelido novo — e é por isso que
`gerar_codigo_convite` é `security definer`: sob o RLS ele só veria os códigos
da própria conta, acharia o sorteio livre, e o `unique` recusaria a linha com
um erro que não explica nada.

**"Uso" é agendamento MARCADO, não visita.** O WhatsApp abre o link sozinho
para montar a prévia; contar visitas gastaria o convite sem ninguém ter
clicado. Abrir e desistir não gasta nada, e recusa por horário ocupado também
não — o contador sobe depois do `insert`, e só se ele passar.

**Uso não volta quando o agendamento é cancelado.** O convite mede quantas
vezes foi usado, não quantas pessoas apareceram.

**Dois cliques no mesmo segundo num convite de uma vaga.** Quem resolve é o
`for update` na linha do convite dentro de
`criar_agendamento_publico_por_chave`: o segundo espera o primeiro e lê o
contador já atualizado. Sem a trava, os dois leriam `usos = 0`.

**Convite inválido NÃO é 404.** Expirado, esgotado e desligado têm frase
própria na tela pública: o endereço está certo e a barbearia existe, e quem
cai num 404 fica tentando o mesmo link achando que digitou errado. A tela
**não** oferece o link fixo como saída — um convite de cinco vagas que termina
entregando a porta aberta não é um convite de cinco vagas.

**Desligar é interruptor, não exclusão.** A linha fica, `revogado` vira true,
e dá para religar. Por isso não pede confirmação: não há o que se perder. E
"a barbearia desativou esse link" é uma resposta melhor que "link não
encontrado" para quem recebeu o papel semana passada.

**As funções novas CHAMAM as antigas, não as copiam.**
`agenda_publica_por_chave` e `criar_agendamento_publico_por_chave` resolvem a
chave e delegam para `agenda_publica` / `criar_agendamento_publico`. Duplicar
ali dentro criaria uma segunda cópia das regras de expediente, de grade, de
folga e de sobreposição — esperando divergir no primeiro ajuste.

## Aviso de agendamento no celular

Marcou pelo link público, o celular da barbearia toca — com o BARBOS
fechado, porque quem mostra a notificação é o service worker
(`public/sw.js`) e não a página. É Web Push, sem SMS e sem custo.

**No iPhone só funciona com o BARBOS na tela de início.** O iOS não
entrega push para site aberto no Safari. É por isso que existe
`app/manifest.ts`: sem manifesto com `display: standalone`, o Safari não
oferece a instalação direito. A tela detecta esse caso ANTES e mostra os
três toques, em vez de um botão que falharia sem explicar.

**`/sw.js` e `/manifest.webmanifest` estão em `ROTAS_ABERTAS`.** Barrados,
o proxy devolvia 307 para o login e o navegador recebia HTML no lugar do
arquivo: o worker não registra e a instalação não acontece — em silêncio.
O navegador pede os dois sem cookie em várias situações, então exigir
sessão ali seria exigir o impossível.

### Dois avisos, e eles não competem

**Push** avisa a BARBEARIA na hora, sem depender de ninguém tocar em nada.
**WhatsApp** manda o CLIENTE para a conversa com o recado pronto, logo
depois de marcar — e aí a barbearia fica com o contato salvo e um canal
aberto para remarcar.

O redirecionamento é automático (`window.location.href` num efeito, assim
que o horário entra). No celular isso ABRE O APLICATIVO e a página fica
viva atrás: voltando ao navegador, a confirmação ainda está lá. O botão
"Avisar no WhatsApp" continua na tela e não é redundância — aparelho sem
WhatsApp, pessoa que volta sem mandar, ou navegador que segura a
navegação precisam de um jeito de tentar de novo. Redirecionamento
automático sem saída é armadilha.

**`agendarPeloLink` não chama `revalidatePath`, e não pode voltar a
chamar.** Com ele a resposta da ação traz a página inteira de novo, o
salto para o WhatsApp corta essa resposta no meio, e o Safari transforma o
corte em erro: a pessoa via "Não foi possível abrir esta tela" com o
horário JÁ marcado. Medido em 19/12/2026 no motor do iPhone: 4 de 4 com
ele, 0 de 9 sem ele. No Android não acontecia.

**O telefone passou a ser público na tela de agendar (0036).** A view da
loja continua sem ele; só `agenda_publica` o entrega, porque sem número
não há para onde redirecionar. Decisão do Gabriel em 23/10/2026, com a
consequência na mesa: quem tem o link vê o número. O campo em Barbearia
diz isso na ajuda. Se um dia for preciso um número só para atendimento, o
lugar é uma coluna nova em `barbearias` — não um `if` na tela.

**Desde a 0039 o destino é o BARBEIRO, e a barbearia virou reserva.**
Quem corta o cabelo é quem sabe remarcar, quem precisa saber do atraso de
dez minutos e quem perde a tarde quando o cliente some; mandar tudo para
o número geral obrigava alguém a repassar. Pedido do Gabriel em
25/10/2026.

O preço disso é maior que o da 0036 e está escrito no cabeçalho da
migração: **o celular de TODA a equipe ativa desce para o navegador de
quem abre o link** — não só o do barbeiro escolhido, porque é a lista
inteira que monta o seletor. Conferido na tela: os quatro números
aparecem no código-fonte da página. E o número da 0036 é da empresa,
enquanto este é da PESSOA, e a conta que decide não é a dela. Se um dia a
equipe quiser separar trabalho de pessoal, o lugar é uma coluna nova em
`barbeiros` (`telefone_publico`).

A reserva da barbearia **não** é para barbeiro sem telefone — a 0014
proíbe isso no banco, e está testado. Ela cobre a tela nova falando com
um banco sem a 0039: ali o telefone chega indefinido e o cliente vai para
a barbearia, como ia antes, em vez de ficar sem WhatsApp durante a janela
do deploy.

**A montagem do recado mora em `recadoDoAgendamento`** (lib), fora do
componente, porque o destino tem três saídas (barbeiro, barbearia,
ninguém) e o texto muda junto: falando com o barbeiro o recado o
cumprimenta pelo nome e o serviço vai sozinho; falando com a barbearia
ele é impessoal e o serviço leva o "com FULANO", porque aí quem lê
precisa saber de quem é o horário.

**`linkDoWhatsApp` decide o código do país pelo TAMANHO, não pelo
começo.** `55` também é o DDD de Santa Maria: um celular de lá tem 11
dígitos começando em 55 e AINDA precisa do país na frente. Só com 12 ou
13 dígitos é que o país já veio.

**Desde a 0042 o telefone do cliente mora em `clientes`, não mais no
agendamento — ver "Clientes", mais abaixo.** O parágrafo seguinte é a
história de como ele chegou lá.

**Desde a 0047 (12/11/2026), o telefone é obrigatório só na PÁGINA
PÚBLICA. Na agenda da barbearia ele é opcional** — ver "Clientes",
mais abaixo. O parágrafo seguinte é a história de antes.

**O telefone do cliente é obrigatório, e a coluna aceita null (0037).**
Não é contradição: existem agendamentos gravados antes do campo existir,
e `not null` recusaria a própria migração. O obrigatório vale para o que
entra agora e mora no formulário mais a ação de servidor; o banco cobra
só o FORMATO (10 ou 11 dígitos, ou null). Editar um agendamento ANTIGO
não exige o número — exigir prenderia a dona num formulário que não
salva, para descobrir o telefone de um cliente de agosto. Quem marca
hoje informa.

A RPC pública exige o telefone desde a **0038**, aplicada logo depois do
deploy de 23/10/2026 (merge 077d0c5). A 0037 tinha aceitado chegar sem
número de propósito — o banco é o mesmo da produção, e exigir ali teria
derrubado o agendamento online que estava no ar por causa de uma tela
que ainda não tinha subido. A ordem importa e é a mesma sempre que uma
RPC pública ganhar argumento obrigatório: migração frouxa, deploy,
migração que aperta.

**A primeira opção do seletor de barbeiro é "Selecione um barbeiro".**
Antes o campo nascia no primeiro da lista, e quem não mexesse nele
marcava com um barbeiro que não escolheu — na tela pública isso é pior
ainda, porque para quem está marcando os nomes não significam nada. O
valor da opção é `SEM_BARBEIRO` e não `""`: o Radix usa a string vazia
para dizer "nada escolhido", e um `SelectItem value=""` estoura. O
formulário traduz de volta para `""` na saída, que é o que as validações
já chamam de "não escolheu".

Consequência aceita: enquanto ninguém escolhe barbeiro, a faixa do dia e
a lista de horários não têm como saber o que está ocupado, e mostram o
dia inteiro. Quem escolhe o barbeiro depois pode cair num horário que já
era de alguém — e aí quem recusa é a trava de sobreposição, com o recado
"esse horário já está ocupado".

### Como o aviso sai sem sessão

Quem marca pelo link não tem conta, e é NESSE instante que o aviso
precisa sair. As assinaturas são fechadas por RLS e a chave
`service_role` é proibida aqui, então a ponte é `avisar_agendamento`
(0035): `security definer`, com três travas que a tornam inútil para
quem não acabou de marcar de verdade — exige o id de um agendamento que
existe, recusa agendamento com mais de 2 minutos, e é de TIRO ÚNICO
(carimba `avisado_em`). O carimbo também dá idempotência: ação repetida
não avisa duas vezes.

Endurecer mais significa mover o envio para uma Edge Function com a
chave VAPID guardada lá, e aí as assinaturas nunca saem do banco.

**O envio roda em `after()`**, depois da resposta. O horário já está
gravado e quem marcou precisa ver "Horário marcado" agora, não depois de
esperar a Apple e o Google. E se o envio falhar, o cliente não tem o que
fazer com esse erro. Sem `after()` restariam duas escolhas ruins: prender
a confirmação numa rede que não é nossa, ou disparar e esquecer — e em
servidor sem estado a função congela depois da resposta, matando o envio
no meio.

**A chave VAPID privada nunca pode ter prefixo `NEXT_PUBLIC`.** Com ela
qualquer um manda notificação em nome do BARBOS para quem já assinou. A
pública vai para o navegador de propósito, que é o papel dela. O contato
(`VAPID_CONTATO`) é a URL do site e não e-mail pessoal: esse valor viaja
em toda requisição para a Apple e o Google.

**404 e 410 do serviço de push apagam a assinatura; o resto, não.** Os
dois significam navegador desinstalado ou permissão revogada — não volta.
Qualquer outra recusa pode ser instabilidade momentânea, e apagar por
causa dela desligaria o aviso da barbearia sem ninguém pedir.

**Cada aviso tem `tag` própria.** Com etiqueta fixa, o segundo aviso
substitui o primeiro em silêncio e duas marcações viram uma só.

**Tem botão de testar.** Sem ele, conferir se o aviso funciona exigiria
pedir a alguém que marcasse de verdade — e esse é o tipo de recurso que a
pessoa descobre que não funcionava no dia em que precisava dele.

## Folga é a exceção da semana, não a semana

"Dias de atendimento" responde **toda semana** — desmarcar a segunda fecha
todas as segundas do ano. Folga (tabela `folgas`, migração 0020) responde
**um dia**: feriado, viagem, casamento. São perguntas diferentes e por isso
moram em tabelas diferentes; a segunda foi feita porque a primeira não
consegue dizer "dia 7 eu não abro".

Na tela elas ficam juntas — o botão **Folgas** na mesma fileira dos dias da
semana — porque na cabeça da dona a pergunta é uma só: "quando eu abro".

**Folga NÃO cancela ninguém.** Ela fecha o dia para horário NOVO; quem já
estava marcado continua na agenda. Apagar agendamento por tabela seria decidir
no lugar da dona, e ela é quem sabe se já avisou o cliente. Por isso
`marcarFolga` devolve `aviso` com quantas pessoas já estão naquele dia — a
tela consegue contar isso sem ter o mês inteiro carregado, e sumir com o
número seria mentir por omissão.

**Três lugares recusam, e é de propósito:** o formulário (para dizer ONDE
desmarcar), a ação de servidor (`criarAgendamento` e `atualizarAgendamento`,
que é o endereço HTTP público) e a RPC pública `criar_agendamento_publico`.
Editar também checa: mover um horário PARA um dia de folga é marcar num dia
fechado. Já quem estava lá antes continua editável — a checagem é sobre a data
de destino.

**Folga tem hachura própria (`.dia-de-folga`), não entra no `businessHours`.**
No `.fc-non-business` ela ficaria idêntica a um domingo, e "fechei neste
feriado" viraria "nunca abro nesse dia". A hachura é mais densa e o rótulo
"Folga" fica escrito na célula — nunca só o cinza.

**Na tela pública, dia fechado troca os horários por "Fechado nesse dia"** —
folga e dia da semana sem atendimento, do mesmo jeito. Até 19/12/2026 o dia
da semana passava: o cliente via todos os horários e só levava a recusa do
banco depois de confirmar. Quem responde é `atendeNoDiaDaSemana`, e quem
barra continua sendo a RPC.

**A tela pública recebe um booleano, não a lista.** `agenda_publica` devolve
`folga` do dia consultado. Mandar as folgas do mês contaria pra fora quando a
barbearia está vazia, e quem abre o link não tem o que fazer com isso.

**Sem a 0020 a agenda continua abrindo.** `listarFolgas` devolve `[]` no
`42P01` em vez de estourar: essa leitura vem grudada na configuração e no
cardápio, e derrubá-la levaria junto a legenda e a lista de serviços. Quem
tentar MARCAR uma folga é que recebe o erro, com o nome do arquivo.

**Folga que já passou não se desmarca.** O mini calendário não deixa marcar
antes de hoje, e a lista só mostra as próximas: o dia acabou, e o sombreado no
calendário é histórico — desfazer não desfaz nada.

## O modal abre no próximo horário livre

`proximoHorarioLivre` (`lib/agenda/horarios.ts`) escolhe o horário que o campo
mostra ao abrir "Novo agendamento" — e o mesmo vale para a tela pública. Antes
era sempre a abertura da loja, o que só estava certo às 9 da manhã: às 15h,
com a manhã cheia, quem marcava corrigia o campo toda vez, e quem esquecia
levava um "horário ocupado" que ele mesmo tinha acabado de causar.

A varredura anda de 15 em 15 — o mesmo `PASSO_MIN` do arraste e do `step` do
campo — e um horário só serve se **termina** antes de fechar: sugerir 18:45
para um corte de 1h numa loja que fecha às 19h empurra o problema pro barbeiro.
Quem responde se está livre é a `conflitoCom` do formulário, a mesma; duas
respostas diferentes para a mesma pergunta é como o aviso e a tela divergem.

**Sendo hoje, o piso é o relógio**, arredondado pra cima: às 14:07 o próximo
começo é 14:15. Em outro dia o piso é a abertura — a hora do relógio não tem
nada a ver com terça que vem.

**Nada disso pode ler o relógio durante a hidratação.** O modal só calcula com
`aberto` verdadeiro (a `key={sessao}` remonta a cada abertura, então o cálculo
cai na hora do clique); a tela pública recebe o valor **pronto do servidor**,
por prop. Ler `agoraNaBarbearia()` num `useState` que roda no servidor repete
o defeito do seletor de barbeiro: o HTML sai com uma hora, o navegador hidrata
com outra.

Sem vaga nenhuma — dia cheio, ou já passou da hora de fechar — a função
devolve `null`, e quem chama volta pra abertura. `null` explícito em vez de um
"09:00" silencioso: o dia escolhido é que está errado, e o conserto é trocar a
data.

## O bloco de horário arrasta

Na linha do tempo do modal de agendamento, o bloco âmbar é arrastável. Três
jeitos de escolher a hora, e os três encaixam de 15 em 15 (`PASSO_MIN`): tocar
na faixa, arrastar o bloco, ou setas com o bloco em foco (Shift = de hora em
hora). Passo diferente entre eles faria um dedo dar 16:07 e o outro 16:00.

**Pointer Events, não mouse + touch separados.** Um caminho só para dedo,
caneta e mouse, e `setPointerCapture` mantém o arraste vivo quando o ponteiro
sai do bloco — que é o normal ao puxar rápido. O bloco leva `touch-none`,
senão o navegador rola a faixa em vez de arrastar.

**Arrastar não pode ser o único jeito.** `role="slider"` com `aria-valuetext`
no formato "16:00 às 17:00" (o leitor de tela não lê "980" como horário), mais
as setas. Para cima = mais cedo, seguindo o que o olho vê na faixa, e não a
convenção de slider em que subir aumenta o valor.

**Duas armadilhas que já morderam, e por isso estão marcadas no código:**

- a rolagem automática que centraliza o bloco **precisa ficar quieta durante o
  arraste** (`arrastandoRef`), senão a faixa foge debaixo do dedo a cada pixel;
- o clique no bloco **para de subir** (`stopPropagation`), senão soltar o
  arraste conta como clique na faixa e joga o bloco pra posição do ponteiro.

`definirInicio()` compara com o horário atual antes de avisar o formulário:
sem isso, cada pixel de arraste viraria um render do modal inteiro, checagem
de conflito junto.

**Limite conhecido:** não há auto-rolagem ao arrastar até a borda. Para mover
o bloco além do trecho visível, rola-se a faixa antes.

## Horário fixo — migração 0051

"Toda quinta às 18h é do João." Pedido do Gabriel em 01/12/2026: o barbeiro
fixa ao marcar ou editar, na agenda (nunca no link público), e escolhe no
select de 1 a 4 semanas.

- **A regra mora em `horarios_fixos`; cada data é um agendamento comum**
  (`horario_fixo_id` + `data_original`). A trava de sobreposição, o link, a
  loja, a comanda e o dashboard não sabem que fixo existe.
- **120 dias reservados**, renovados pelo pg_cron (00h30). O link marca até
  90: reservar menos deixaria um cliente pegar a vaga daqui a três meses.
  Mudou um, confira o outro.
- **Uma função responde "essa data está livre?"** (`datas_do_fixo`), para a
  conferência da tela e para a gravação.
- **Ocupado, folga e fora do expediente são PULADOS** e anotados em
  `horarios_fixos_pulos`; saindo o motivo, a data volta. Só `excluido` é
  definitivo. Por isso excluir passa SEMPRE por `excluir_agendamento`: um
  `delete` direto renasce na rotina da noite.
- **`data_original` não muda quando o dia é movido.** É o que impede a rotina
  de recriar o dia.
- **"Este e os próximos" encerra a regra (`fim`) e abre outra.** Nunca apaga
  dia passado, concluído ou com consumo lançado.
- **Exige telefone**: a rotina roda sem sessão, e o gatilho da 0047 só aceita
  agendamento sem cliente de quem tem.
- **Reajuste de preço alcança as datas futuras do fixo** (gatilho em
  `servicos`); a duração não. Exceção, decidida, ao "preço congelado".
- **Barbeiro ou serviço desativado pausa a regra**, e a lista em Configurar
  agenda diz "Precisa de atenção".
- **Só as funções escrevem** nas duas tabelas; as internas são fechadas até
  para quem está logado.

**A ordem de subir:** 0051 antes do deploy. Só acrescenta. Sem ela a agenda
abre igual, e fixar responde "Rode a migração 0051".

## Conta do barbeiro — migrações 0052 e 0053

O barbeiro entra com e-mail e senha próprios. Barbeiro **sem conta continua
valendo**: `user_id` nulo é o normal.

**Ele opera a casa inteira (0053, decisão do dono):** agenda de toda a equipe,
clientes, estoque, dashboard com registro manual, loja, link de agendamento e o
próprio perfil. **Só a barbearia:** equipe, convites de barbeiro, serviços e
preços, horário e folgas da casa, dados da conta, avisos e assinatura.

- **Tabela nova escolhe um lado.** Operação: política com `barbearia_da_sessao()`.
  Gestão: `barbearia_dona()`. Na escrita, conferir que serviço e barbeiro são da
  casa: a chave estrangeira de `agendamentos` não olha a barbearia.
- **Gravar linha nova usa `casaDaSessao()`**, nunca `user.id`: para o barbeiro, o
  id da conta não é o da barbearia.
- **Horário e folga:** todos veem, só ele e a dona mudam (`horario_ao_alcance`).

- **O registro nunca é recriado.** Aceitar o convite preenche o `user_id` da
  linha que já existe; id, agendamentos e histórico ficam. Linha nova só nasce
  para profissional novo, e só na conclusão do cadastro.
- **Quem manda é o banco.** A tela esconde, a RLS recusa. O gatilho
  `proteger_vinculo_do_barbeiro` barra trocar `user_id` por fora do aceite.
- **Perfil em uso.** A mesma pessoa pode ter a própria barbearia e atender em
  outra. O cookie `barbos-perfil` vira o header `x-barbos-perfil`, e
  `barbeiro_da_sessao()` confere o vínculo: header falso não dá acesso.
- **O convite é copiado, não enviado.** Sem e-mail e sem API de WhatsApp.
  Vale 7 dias; copiar não renova. O código vai depois do `#`, que o navegador
  não manda ao servidor: não cai em log. Não pôr em query, nem em
  `console.error`.
- **Abrir o link não gasta o convite**, senão a prévia do WhatsApp gastaria.
- **Convite não redefine senha.** Conta existente entra com a senha atual.
- **Horário do barbeiro é recorte do da casa** (`configuracaoDoBarbeiro`): nunca
  abre num dia em que ela está fechada. Sem linha em `horarios_barbeiro`, segue
  a casa.
- **Folga não desmarca ninguém.** Bloqueia horário novo e avisa quantos já
  estavam lá, igual à folga da barbearia.
- **Foto** no bucket público `barbeiros`, um arquivo novo por troca. Sem foto,
  a inicial (`Avatar`), em toda tela.

O aceite cria a conta com `signUp` e depende da **confirmação de e-mail
desligada**, como está hoje. Se for ligada, o `signUp` deixa de devolver sessão
e o barbeiro teria de confirmar o e-mail antes de aceitar.

Subir a migração **antes** do deploy: o código tolera o banco sem ela.

## Clientes — migrações 0042 e 0043

**O cliente é um cadastro, e o agendamento aponta para ele.** Até a 0041 o
nome e o telefone eram copiados em cada agendamento, cada cópia do jeito
que foi digitada (238 telefones com máscara, 238 sem). Agora `clientes`
guarda nome e telefone uma vez, e `agendamentos.cliente_id` aponta para
lá. O agendamento guarda só o que é dele: serviço, barbeiro, data, hora,
observação, estado — e preço e duração, copiados de propósito (ver acima).

As decisões do Gabriel em 10/11/2026, que o cabeçalho da 0042 detalha:

1. **Cliente é da barbearia**, não um cadastro único do BARBOS. O mesmo
   telefone em duas barbearias são duas linhas, e nenhuma vê a lista da
   outra. A chave estrangeira é COMPOSTA — `(barbearia_id, cliente_id)` →
   `clientes (barbearia_id, id)` —, então o banco recusa um agendamento da
   barbearia A apontando para um cliente da B.
2. **A tela pública devolve o nome resumido** ("GABRIEL L."), por
   `cliente_publico`. Ela abre sem sessão e dá para testar telefones nela.
3. **Um telefone, um cliente — e o agendamento diz quem é atendido.**
   `agendamentos.nome_atendido` guarda quem senta na cadeira quando não é
   o dono do telefone: o filho, ou o avulso que chega sem telefone e o
   barbeiro põe o PRÓPRIO número (eram 108 agendamentos na Olliverr, com 59
   nomes, e 10 na BARBOS). A agenda mostra `nome_atendido` quando existe.
   O telefone de um barbeiro ou da barbearia vira cliente com o nome da
   casa. Não é repetição: o cadastro é o contato, `nome_atendido` é a
   pessoa, e só existe quando difere.

   A tela pública nunca renomeia o cadastro. Na agenda interna, nome
   diferente do cadastro abre a escolha "Corrigir o nome no cadastro"
   (desmarcada = outra pessoa neste horário, que é o que não estraga o
   cadastro do barbeiro). Quem decide "é o mesmo nome?" é o banco
   (`salvar_cliente`, `normalizar_nome`), uma regra só para as duas telas.
   No começo isto era um "Para: FULANO" na observação; saiu porque a
   agenda passaria a mostrar o nome do dono do telefone para todo avulso.
4. **Agendamento antigo sem telefone fica sem cliente**, com o nome em
   `agendamentos.cliente_nome`, como histórico. Eram 321, todos passados.
   A 0043 cobra "um ou outro": cliente OU nome antigo, nunca os dois — e
   `nome_atendido` só com cliente.
5. **Na tela pública, quem digita o nome escreve nome e sobrenome**
   (`temNomeESobrenome`, e a RPC cobra de cliente novo). Quem já tem
   cadastro não digita nada. A agenda interna não cobra: ali o barbeiro
   escreve o apelido que usa no balcão.

**O telefone é guardado só com números**, e a regra mora num lugar só:
`normalizar_telefone` (tira máscara, o 55 do país e põe o 9 do celular
antigo). O gatilho de `clientes` aplica sempre. A máscara é da tela — o
repositório devolve `clienteTelefone` mascarado, como sempre foi.

**O telefone vem primeiro no formulário.** Assim que fica completo
(`telefoneCompleto`: 11 dígitos, ou 10 de fixo), o formulário pergunta
ao banco e preenche o nome. A busca sai do evento de digitar, não de um
efeito, e `ultimaBusca` descarta a resposta de um número que já mudou.

**A ordem de subir é a da 0037/0038:** 0042 (frouxa, compatível com o
código no ar — o gatilho de transição `agendamento_com_cliente` traduz o
código antigo), deploy, e só depois a 0043, que apaga o gatilho e a
coluna `cliente_telefone`. Rodar a 0043 com o código antigo no ar quebra
a agenda: ele grava na coluna que ela apaga.

### Telefone opcional na agenda da barbearia — migração 0047

**No link de agendamento o telefone continua obrigatório; na agenda da
barbearia, não** (pedido do Gabriel em 12/11/2026). O barbeiro marca o
avulso que chegou na porta ou ligou, e nem sempre tem o número.

- **Sem telefone, não há cadastro de cliente.** O agendamento guarda só o
  nome em `cliente_nome` — o mesmo formato dos antigos da decisão 4 — e o
  `check` da 0043 (cliente OU nome) segue igual. Quem decide é
  `quemSentaNaCadeira`, em `app/(sistema)/agenda/acoes.ts`, a mesma para
  marcar e para editar.
- **O gatilho `agendamento_novo_tem_cliente` foi afrouxado, não apagado.**
  Agendamento novo sem cliente só passa quando quem grava é a própria
  barbearia, logada (`auth.uid() = barbearia_id`). A página pública roda
  sem sessão, então continua barrada pelo banco — além de a RPC pública
  responder "Informe seu telefone com DDD" quando o número falta. Ensaio
  de 12/11/2026: 7 testes, inclusive sem sessão e outra conta tentando.
- **Telefone pela metade continua sendo erro.** Opcional não quer dizer
  que aceita lixo: se veio algo, tem que ter 10 ou 11 dígitos.
- **Editar e apagar o telefone solta o agendamento do cliente** (fica só
  o nome; o cadastro continua). É a barbearia mexendo nos dados dela.
- Agendamento sem telefone não tem WhatsApp nem busca do nome — a agenda
  e a loja mostram o `cliente_nome`, como já faziam com os antigos.

**A ordem de subir:** 0047 antes do deploy. Ela só afrouxa o gatilho, e o
código antigo sempre manda cliente. O código novo sem ela responde
"Informe o telefone ou rode a migração 0047" a quem marcar sem número.

## Pagamento (Asaas) — migração 0041

**A barbearia só entra no sistema com o pagamento em dia.** Quem diz é
`barbearias.pagamento_ativo`, e quem escreve nela é SÓ o banco: o webhook
do Asaas, o agendador diário (pg_cron, 00h15) e as ferramentas de liberar
na mão. A coluna é um resultado, recalculado dos `pedidos`:

| Plano | Vale até |
|---|---|
| mensal (cartão, recorrente) | o próximo vencimento **+ 7 dias** de tolerância |
| anual no cartão (até 12x) ou no PIX (10% off) | 12 meses do pagamento, sem tolerância |
| manual (liberada por fora) | alguém bloquear |

Decisões do Gabriel em 10/11/2026: 7 dias para a mensalidade, o anual
bloqueia sozinho no vencimento, e **a página pública de agendamento
continua funcionando** com a barbearia bloqueada (o bloqueio é só das rotas
privadas, no `proxy.ts`).

### O caminho de quem assina

```
site #planos ─▶ /assinar?plano=…  abre o checkout no Asaas, grava o pedido
             ─▶ checkout do Asaas (pagina hospedada por eles)
             ─▶ site.barboss.com.br/obrigado?pedido=…   (regra de dominio)
             ─▶ /cadastrar?pedido=…  formulario só com o pedido pago
             ─▶ ao_criar_usuario liga o pedido a conta → pagamento_ativo
```

**O pedido é a chave de tudo.** Sorteado em `/assinar`, vai para o Asaas
como `externalReference`, volta no endereço do cadastro e viaja no
`signUp` (`raw_user_meta_data.pedido`). Cada cobrança do Asaas diz de
onde veio (`checkoutSession`, `subscription` ou `installment`), e é assim
que as mensalidades seguintes acham o pedido.

**A volta passa pelo site** porque o Asaas só aceita `successUrl` do
domínio cadastrado em Minha Conta > Informações — hoje
`site.barboss.com.br`. A página de obrigado de lá repassa o pedido.

**O `successUrl` não prova pagamento.** Quem prova é o webhook. Por isso o
cadastro com pedido "aguardando" espera (`ConfirmandoPagamento`) em vez de
abrir o formulário.

### Sem service_role, com segredo

O webhook não tem sessão e a `service_role` continua proibida. A ponte são
funções `security definer` (`registrar_pedido`, `asaas_evento`) que exigem
um segredo guardado na tabela `segredos` — o mesmo `ASAAS_WEBHOOK_TOKEN`
que o Asaas manda no cabeçalho `asaas-access-token`. Sem ele, a chave anon
(pública) não libera conta nenhuma. `pedidos`, `eventos_asaas` e
`segredos` têm RLS ligado e nenhuma política: a API não lê nem escreve.

**A dona não consegue se liberar.** A política "edita a propria barbearia"
deixa ela mudar a própria linha, então o gatilho `proteger_pagamento_ativo`
devolve o valor antigo quando quem escreve é `anon`/`authenticated`.

**O mesmo valor em três lugares:** Vercel (`ASAAS_WEBHOOK_TOKEN`), painel
do Asaas (token do webhook) e tabela `segredos`. Trocar é trocar os três.
Roteiro em `supabase/manutencao/pagamento.sql`.

### Na mão

Pelo SQL Editor, nunca pela API: `liberar_barbearia(email)`,
`bloquear_barbearia(email)` e `gerar_convites(n)` — link de cadastro já
liberado, para quem pagou por fora e ainda não tem conta (as 27 barbearias
de novembro de 2026 entram assim).

### O preço mora em dois lugares

`lib/pagamento/planos.ts` (o que o Asaas cobra) e `site/lib/planos.ts` (o
que o site mostra). Dois projetos na Vercel, um não importa o outro. Mudou
um, muda o outro no mesmo commit.

### A ordem de subir

Migração primeiro: a 0041 é compatível com o código no ar (a coluna nova
ninguém lê, e o proxy deixa passar quando a leitura falha). Depois o
deploy do sistema com as duas variáveis, depois o webhook no Asaas
(apontar para uma rota que ainda não existe faz o Asaas pausar a fila), e
por último o site.

## Documentos legais e cookies — migração 0050

Pedido do Gabriel em 30/11/2026. `/termos`, `/privacidade` e `/cookies`
(grupo `app/(legal)`) abrem sem conta e com pagamento pendente: as três
estão em `ROTAS_ABERTAS`.

- **O texto descreve o que o código faz.** Mudou prazo, preço, dado guardado
  ou fornecedor, mude o texto E a data em `lib/legal/documentos.ts`. Preço
  sai de `PLANOS`. Ligar o Resend inclui ele nos fornecedores.
- **Quem responde pelo BARBOS mora em `lib/legal/empresa.ts`.** Campo `null`
  não aparece. Nunca inventar CNPJ, endereço ou e-mail.
- **O aceite é da barbearia, no cadastro.** A caixa manda a VERSÃO que estava
  na tela (`VERSAO_DO_ACEITE`); o servidor recusa a vazia e a antiga. Quem
  grava em `aceites` é o gatilho `ao_criar_usuario`, com a hora do banco. A
  API não escreve lá. Contas de antes da 0050 não têm aceite.
- **O aviso de cookies (`components/cookies/`) só pergunta pelo que existe**:
  tema e barbeiro da agenda (`lib/cookies/categorias.ts`). Sem resposta,
  nada opcional é gravado; recusar apaga o que havia. Toda gravação nova no
  navegador passa por `podeGuardar` ou entra como necessária em `/cookies`.
- **Recusar e aceitar têm o mesmo peso**, e nenhum é âmbar. Nada vem marcado.
- **Sem aceite, o tema troca mas não fica**: `TemaToggle` usa o evento de
  `storage`, porque o `setTheme` do next-themes sempre grava.
- **O site de apresentação não tem aviso** porque não grava nada. Só os links
  no rodapé. Entrou medição ou anúncio lá, o aviso entra junto.

**A ordem de subir:** 0050 antes do deploy. Só acrescenta. Código novo sem
ela cria a conta normalmente, mas o aceite não é registrado.

## Painel Admin e notificações — migração 0044

**Uma conta só é admin: a BARBOS.** Pedido do Gabriel em 10/11/2026.
`barbearias.admin` abre o grupo "Painel Admin" no menu (Barbearias,
Movimento, Notificações). Três travas, nenhuma na tela:

- índice único parcial `barbearias_um_admin`: no máximo UMA linha com
  `admin = true` no banco inteiro;
- gatilho `proteger_admin`: a API (`anon`/`authenticated`) nunca liga nem
  desliga a coluna — mesma ideia do `proteger_pagamento_ativo`, porque a
  política "edita a propria barbearia" deixa a dona mudar a própria linha;
- trocar quem é admin só pelo SQL Editor (postgres).

**Quem barra o dado é o banco, não a tela.** O layout de `/admin` devolve
404 para quem não é admin (dizer "acesso negado" já contaria que a tela
existe), mas a barreira de verdade são as funções `admin_barbearias`,
`admin_movimento` e `admin_comunicados`: todas `security definer`, todas
começam por `sou_admin()` e respondem 42501 — nunca uma lista vazia. As
ações de servidor de `app/(sistema)/admin/acoes.ts` não conferem "é
admin?" por conta própria, de propósito: a checagem na aplicação é a que
alguém esquece de copiar para a próxima ação. Ensaio de 10/11/2026: 41
testes, inclusive outra barbearia tentando se promover, publicar,
editar e apagar notificação, e a chave anon chamando tudo (401).

**O painel vê SOMAS, nunca linhas.** `admin_movimento(inicio, fim)` lê as
MESMAS views do dashboard (`servicos_no_caixa`, `vendas_no_caixa`), então o
número de uma barbearia no painel é o número que ela vê no dashboard dela
sem filtro — o ensaio comparou as três barbearias em três períodos.
"Agendamentos" é a única conta própria: marcados no período, sem os
cancelados. Barbearia sem movimento aparece zerada: parada é informação.

**A situação do pagamento vem pronta** (`admin_barbearias.situacao`):
`em_dia`, `liberada` (manual), `tolerancia` (mensalidade vencida, dentro
dos 7 dias) e `bloqueada`. "Adimplente" no filtro = em dia ou liberada;
tolerância conta como inadimplente — entra no sistema, mas não pagou.

**O filtro do Movimento é o do dashboard.** O período saiu de
`lib/dashboard/filtros.ts` em funções próprias (`periodoDaBusca`,
`periodoParaBusca`, `intervaloDoPeriodo`, `rotuloDoPeriodo`) e o seletor
virou `components/dashboard/painel-periodo.tsx`, usado pelos dois
diálogos. No lugar de serviço/barbeiro/produto entram barbearias e
pagamento (`lib/admin/filtros.ts`). Mora na URL, aplica com `pushState`.

### Convidar barbearia — migração 0048

**Painel Admin → Barbearias → "Convidar barbearia"** (pedido do Gabriel em
30/11/2026): e-mail, nome (opcional) e meses de acesso (1 a 60).

- **O convite É um pedido `manual` já pago**, com `convite_email`,
  `convite_nome` e `convite_meses`. O link, a tela de cadastro e o bloqueio
  diário são os da 0041; o plano aparece como "Liberada à mão".
- **Os meses contam do CADASTRO, não do convite.** Quem grava o
  `acesso_ate` é o gatilho `ao_criar_usuario`.
- **Vale só no e-mail convidado.** A tela trava o campo, a ação recusa
  outro e-mail, e o gatilho não libera a conta: a barreira é ele.
- **Pendente = pago, sem barbearia e SEM `acesso_ate`.** Só `barbearia_id`
  não basta: apagar a conta o devolve a null, e o convite velho voltaria
  a valer.
- **O envio do e-mail está DESLIGADO, por escolha** (Gabriel, 30/11/2026).
  Sem `RESEND_API_KEY`, `envioLigado()` é falso e a tela não fala de
  envio: "Criar convite" e a mensagem pronta. Criar a chave na Vercel (e
  Redeploy) liga tudo, sem mexer no código.
- **Ligado, quem manda é o Resend** (`lib/email/resend.ts`, um
  `fetch`, sem pacote). E-mail que
  não sai NÃO desfaz o convite: o link já vale, a tela diz o motivo e
  mantém a mensagem pronta (copiar, ou `mailto:`). `convite_enviado_em`
  (0049) é o que faz o painel mostrar "e-mail não enviado".
- **O destinatário do reenvio sai do banco**, nunca do navegador, e
  `mandarConvite` não é exportada: em arquivo `"use server"`, exportar
  seria abrir um endereço público que manda e-mail para qualquer um.
- **A chave única do envio** muda a cada envio anotado: clique duplo manda
  um e-mail só, e o reenvio de amanhã manda outro.
- **O link do e-mail usa `SITE`**, a única exceção à regra de `lib/site.ts`:
  mandado do `localhost`, levaria a barbearia para o lugar errado.
- Para ligar, falta também verificar o domínio no Resend (registros no DNS
  da GoDaddy).
- As funções `admin_*` do convite começam por `sou_admin()`.
  `convite_do_cadastro` é aberta, como a `situacao_do_pedido`: o id
  sorteado é a chave.

**A ordem de subir:** 0048 e 0049 antes do deploy. Só acrescentam. O cadastro novo
sem a 0048 segue funcionando; o painel avisa que falta a migração.

### Notificações do sistema

**Na tela é "Notificações"; no banco é `comunicados`.** `lib/notificacoes/`
e o "aviso de agendamento" (0035) já são outra coisa — o push no celular
quando um cliente marca horário. Dois nomes iguais para coisas
diferentes confundiriam quem mexe no código.

O admin publica em Painel Admin → Notificações; toda barbearia lê no sino
do cabeçalho (`/notificacoes`). Dois tipos: **atualização** (fica no
sino) e **alerta** (vira faixa no topo de TODAS as telas até a barbearia
ler ou dispensar). Publicar é imediato, sem rascunho; editar mostra
"editada" para quem já leu.

**"Nova" é decidido no banco** (`meus_comunicados`): não lida E publicada
depois que a conta foi criada. Sem a segunda parte, quem assina hoje
entraria com o sino marcando as notas de versão do ano inteiro. O admin
não recebe as próprias.

**O sino não atrasa navegação nenhuma.** A contagem é pedida pelo
navegador (`useNaoLidos`, a mesma consulta para sino e faixa) e não pelo
layout, que roda a cada clique. Ela se refaz a cada 5 minutos para o
alerta chegar a quem deixa a agenda aberta no balcão o dia todo. Por
isso o `CacheDaConta` passou a embrulhar a tela inteira, cabeçalho
junto — antes ele cobria só o `<main>`.

**Abrir a tela marca tudo como lido, mas o selo "Nova" fica nesta
visita.** A lista é marcada como velha para a próxima vez, não refeita na
hora: tirar o selo no instante em que a pessoa chega apagaria a pista de
onde começar a ler.

**O texto vai como foi escrito — com acento.** É a exceção à regra
"nenhum input aceita acento" (ver lá). As quebras de linha ficam.

**Ação de servidor que LÊ devolve `Consulta<T>`** (`lib/consulta.ts`) e a
tela usa `dadosOuErro()` no `queryFn`. Se ela lançasse, o Next trocaria a
mensagem por um texto genérico em produção. E o `catch` chama
`unstable_rethrow` antes de traduzir (`lib/admin/erros.ts`): `cookies()`
lança um erro interno de propósito no build, e engolido ele fazia o build
registrar "exceção" em toda tela do painel.

**A ordem de subir:** a 0044 só acrescenta e foi aplicada antes do deploy
(10/11/2026). A sessão lê `barbearias` com `select("*")` justamente para
o código novo não derrubar a navegação de todo mundo num banco sem a
coluna `admin`.

### Patch notes — migração 0045

**A atualização virou patch note** (pedido do Gabriel em 10/11/2026, "no
estilo das notas de versão do LoL"). O alerta continua como era.

- **Versão.** Toda atualização tem `versao` (1.0, 1.1, 1.2.3); alerta não
  tem (`check`). A versão do sistema é a MAIOR publicada, e atualização
  nova precisa passar dela — o gatilho `versao_nova_e_maior` recusa com
  22023 e devolve a atual em `detail`. A primeira é a 1.0 (o formulário
  já nasce com ela). Comparação POR NÚMERO (`versao_em_numeros`, e
  `compararVersoes` no TypeScript): 1.10 vem depois de 1.9, e 1.0 = 1.0.0
  — o índice único recusa a segunda. Editar uma versão velha não passa
  pelo gatilho: corrigir o número de uma versão publicada não é lançar
  uma nova.
- **O texto da notificação é o RESUMO** — é ele que aparece no sino. O
  detalhe mora em `comunicado_secoes`: uma seção por parte do sistema
  ("Agenda", "Dashboard", "Nova ferramenta"), cada uma com texto e até 6
  fotos, na ordem em que o admin arrumou.
- **Patch note e seções mudam JUNTOS** (`salvar_atualizacao`, tudo ou
  nada). Ninguém escreve na tabela de seções direto: duas chamadas
  soltas deixariam uma versão publicada com metade das seções se a
  segunda falhasse. Corrigir uma versão TROCA as seções inteiras.
- **Fotos no bucket `patch-notes`, PRIVADO.** Print do sistema pode
  mostrar nome e telefone de cliente da barbearia de teste, e bucket
  público entregaria a foto a qualquer um com o endereço. Toda conta
  logada lê; só o admin envia e apaga (políticas em `storage.objects`).
  A tela recebe endereço ASSINADO de 6 horas (`lib/comunicados/fotos.ts`).
- **A foto sobe na hora, direto do navegador** com a sessão do admin, e o
  "Publicar" leva só os caminhos — uma ação de servidor tem limite de
  tamanho de corpo, e cinco prints passariam dele. Caminho = `<uuid>.<ext>`
  (`fotos_validas` no banco). Foto que subiu e não foi usada (formulário
  cancelado, ou tirada antes de salvar) sai por `descartarFotos`, que só
  apaga o que NENHUMA seção usa. Foto que saiu de uma versão corrigida, e
  as de uma versão apagada, saem do bucket DEPOIS que o banco gravou.
- **`/patch-notes`** mostra a versão do sistema em destaque, o índice das
  versões e cada versão inteira, pela VERSÃO (não pela data). Abrir a
  página marca as atualizações como lidas.
- **A página ocupa a largura toda, e cada seção é um cartão** (pedido do
  Gabriel em 10/11/2026). O cabeçalho da versão (título e resumo) é uma
  faixa; embaixo, uma grade com um cartão por parte do sistema: 1 coluna
  no celular, 2 a partir de `lg`, 3 em `2xl`. Cartões da mesma linha têm a
  mesma altura. O resumo fica limitado a `max-w-3xl`: na tela toda a linha
  de texto passaria de 150 letras. O cartão tem a faixa âmbar à esquerda,
  a mesma do cartão de seção no editor. O esqueleto (`FormaDosPatchNotes`)
  é o mesmo no `loading.tsx` e no carregamento do componente — e mora num
  arquivo SEM `"use client"`: importado de dentro de `patch-notes.tsx`, o
  `loading.tsx` quebrava em desenvolvimento ("Element type is invalid").
- **Tocar numa foto amplia num modal** (`VisorDeFotos`, o `Modal` padrão
  no modo `imagem`), não abre outra aba — pedido do Gabriel em 10/11/2026.
  O modal não tem padding nem margem: ele tem o tamanho da foto, que só
  encolhe se passar da tela (nunca estica nem corta). Setas, contador e o
  "X" ficam POR CIMA da foto, em grafite translúcido (7:1 até sobre foto
  branca). Com mais de uma foto, as setas do teclado também passam, sem
  dar a volta. Enquanto a foto baixa, um quadro "Carregando a foto…".
- **Notificação não lida leva a fita "NOVA"** na diagonal do canto
  superior esquerdo (`FitaDeNovidade`), no sino e em `/notificacoes`. O
  cartão precisa de `relative overflow-hidden` e do canto livre; o sino
  desce o texto (`pt-6`) e esconde o ícone guardando a coluna, o cartão da
  página empurra a primeira linha (`pl-9`). A geometria está no comentário
  do componente.
- **O sino abre um painel** (Sheet) com as 15 mais recentes. Atualização
  leva a `/patch-notes#versao-1-1`; alerta, ao texto inteiro em
  `/notificacoes#notificacao-…`. O número some quando o painel FECHA:
  marcar na abertura apagaria a pista de quais eram as novas.

**A ordem de subir:** 0045 antes do deploy. Ela só acrescenta (as duas
funções que mudam de formato só GANHAM colunas), então o código no ar não
sente. O código novo sem ela responde "Rode as migrações 0044 e 0045".

### Link nas seções — migração 0046

**Cada seção pode levar um link, que vira botão no patch note** (pedido
do Gabriel em 10/11/2026). No editor, o botão "Adicionar link" do card
abre dois campos: o endereço e o texto do botão (opcional; sem ele, "Abrir
link"). Na página o botão vem logo depois do texto da seção, antes das
fotos, e é `outline` — página de leitura não tem ação âmbar.

- **O endereço vai parar num `href` na tela de toda barbearia**, então
  só passa `http(s)://…` ou um caminho do sistema (`/agenda`). Quem recusa
  é o `check` `secao_link_valido`; `normalizarLink` (em
  `lib/comunicados/tipos.ts`) é a mesma regra para a tela avisar antes, e
  `linkSeguro` confere de novo antes de desenhar o botão. Fora ficam
  `javascript:`, `data:`, `mailto:`, e também `//site` e `/\site`, que o
  navegador lê como OUTRO domínio.
- **"youtube.com/x" ganha o `https://` sozinho**, no servidor. O campo
  aceita qualquer tecla, como o resto do modal; quem arruma é a ação.
- **Tela do sistema abre na mesma aba; site de fora abre noutra**, para a
  barbearia não perder o BARBOS de vista.
- Rótulo sem link não existe (`check` `secao_link_rotulo`): tirar o link
  no editor apaga os dois.

**A ordem de subir:** 0046 antes do deploy. Só acrescenta duas colunas
anuláveis e duas chaves no jsonb da `admin_comunicados`; o código novo sem
ela não abre o `/patch-notes` (pede as colunas no embed).

## Aviso no WhatsApp da barbearia — migração 0054

Pedido do Gabriel em 31/12/2026. Mensagem para a BARBEARIA quando alguém
marca pelo link e quando sai versão nova. É a API oficial da Meta (Cloud
API), começando pelo **número de teste**, que só entrega para até 5
celulares cadastrados no painel da Meta. API por QR code está descartada:
pode banir o número e pede servidor ligado o tempo todo.

- **`lib/whatsapp/meta.ts` é lido pelo app E pelos scripts, direto no Node.**
  Por isso não tem `server-only` nem import de valor com `@/`. Nunca importar
  dele em componente de cliente. `lib/whatsapp/servidor.ts` é a porta do app.
- **Só sai MODELO aprovado pela Meta.** Mudar o texto em `MODELOS` não muda o
  aprovado: nome novo e `npm run whatsapp -- criar-modelos`. Conta nova (o
  número da BARBOS) precisa dos modelos criados de novo.
- **Sem as variáveis, ou sem a 0054, nada aparece e nada quebra:** a seção
  some da tela Barbearia. São `WHATSAPP_TOKEN`, `WHATSAPP_NUMERO_ID` e
  `WHATSAPP_SEGREDO`; o script usa também `WHATSAPP_CONTA_ID`.
- **As funções exigem o segredo** (tabela `segredos`, nome `whatsapp`), porque
  devolvem o telefone da barbearia para quem não tem sessão. Roteiro em
  `supabase/manutencao/whatsapp.sql`.
- **O número do aviso não é `barbearias.telefone`**, que é público na página
  de agendar. Só a dona lê e muda; o barbeiro não.
- **O telefone do cliente não vai na mensagem.** Está na agenda e não precisa
  passar pela Meta. O resto está descrito em `/privacidade`: mudou o que
  vai, muda lá.
- **Uma vez só, sem reenvio.** A trava é o `unique` de `envios_whatsapp`. Sem
  resposta da Meta a mensagem pode ter saído, então ninguém tenta de novo.
- **"Aceita" não é "entregue" (0055).** Entrega, leitura e o motivo da falha
  chegam em `/api/whatsapp/webhook`, assinados com a chave secreta do app
  (`WHATSAPP_APP_SECRET`). `WHATSAPP_WEBHOOK_TOKEN` é um valor nosso, só para
  a Meta conferir o endereço. A situação só avança: os avisos vêm fora de
  ordem. `npm run whatsapp -- ligar-webhook` cadastra o endereço.
- **`patch:publicar --publicar` manda WhatsApp de verdade** com as variáveis no
  `.env.local`. Correção não manda.
- Teste: 1 por minuto e 5 por dia, porque cada um pode custar.

**A ordem de subir:** 0054 e 0055, segredo na tabela, variáveis na Vercel,
deploy, e só então `ligar-webhook` (a Meta chama a rota na hora).
