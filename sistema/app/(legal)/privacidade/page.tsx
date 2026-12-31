import type { Metadata } from "next";

import { Documento, LinkDoTexto, Lista, Responsavel, Secao } from "@/components/legal/texto";
import { VERSAO_PRIVACIDADE } from "@/lib/legal/documentos";

export const metadata: Metadata = {
  title: "Política de Privacidade",
  description: "Quais dados o BARBOS trata, para quê, com quem e por quanto tempo.",
};

const INDICE = [
  { id: "quem", titulo: "Quem cuida dos dados" },
  { id: "barbearia", titulo: "Dados da barbearia" },
  { id: "clientes", titulo: "Dados dos clientes da barbearia" },
  { id: "para-que", titulo: "Para que usamos e por quê" },
  { id: "fornecedores", titulo: "Com quem compartilhamos" },
  { id: "fora", titulo: "Dados fora do Brasil" },
  { id: "prazo", titulo: "Por quanto tempo" },
  { id: "seguranca", titulo: "Segurança" },
  { id: "direitos", titulo: "Seus direitos" },
  { id: "menores", titulo: "Crianças e adolescentes" },
  { id: "cookies", titulo: "Cookies" },
  { id: "mudancas", titulo: "Mudanças nesta política" },
] as const;

/**
 * Escrito a partir do que o código e o banco guardam de verdade. Coluna nova
 * com dado pessoal, ou fornecedor novo, muda este texto e a data em
 * `lib/legal/documentos.ts`. Ligar o Resend (envio do convite) inclui ele na
 * lista de fornecedores.
 */
export default function PrivacidadePage() {
  const secao = (id: (typeof INDICE)[number]["id"]) => ({ id, indice: INDICE });

  return (
    <Documento
      titulo="Política de Privacidade"
      versao={VERSAO_PRIVACIDADE}
      indice={INDICE}
      resumo={
        <p>
          Como o BARBOS trata dados pessoais, conforme a Lei Geral de Proteção
          de Dados (LGPD, Lei 13.709/2018). Em resumo: usamos o necessário para
          o sistema funcionar, não vendemos dados e não temos rastreamento nem
          anúncio dentro do sistema.
        </p>
      }
    >
      <Secao {...secao("quem")}>
        <Responsavel />
        <p>São dois papéis, conforme o dado:</p>
        <Lista>
          <li>
            <strong>Dados da barbearia</strong> (conta, pagamento, acesso): quem
            decide é o BARBOS, o <strong>controlador</strong>.
          </li>
          <li>
            <strong>Dados dos clientes e da equipe da barbearia</strong>: quem
            decide é a barbearia, a controladora. O BARBOS é o{" "}
            <strong>operador</strong> e trata esses dados em nome dela.
          </li>
        </Lista>
        <p>
          O e-mail e o WhatsApp acima são os nossos canais para falar sobre
          dados pessoais.
        </p>
      </Secao>

      <Secao {...secao("barbearia")}>
        <Lista>
          <li>
            <strong>Conta:</strong> nome da barbearia, e-mail, telefone (se
            informado) e senha. A senha é guardada embaralhada, e nós não
            conseguimos lê-la.
          </li>
          <li>
            <strong>Aceite:</strong> a versão dos documentos aceitos, a data e a
            hora.
          </li>
          <li>
            <strong>Convite:</strong> o e-mail convidado, o nome (se informado)
            e o prazo de acesso.
          </li>
          <li>
            <strong>Pagamento:</strong> plano, situação, datas, e o aviso que o
            Asaas manda sobre cada cobrança, que pode trazer valor, forma de
            pagamento, identificadores e, no cartão, a bandeira e os últimos
            dígitos. Não recebemos o número completo do cartão.
          </li>
          <li>
            <strong>Uso:</strong> data do último acesso, notificações lidas e
            registros técnicos, como endereço IP, data, hora e navegador.
          </li>
          <li>
            <strong>Aviso no celular, se ligado:</strong> o endereço que o
            navegador dá ao aparelho para receber notificações e o apelido do
            aparelho.
          </li>
          <li>
            <strong>Aviso no WhatsApp, se ligado:</strong> o número que recebe,
            o que você escolheu receber e o registro de cada envio, com a
            confirmação de entrega e de leitura.
          </li>
          <li>
            <strong>Equipe:</strong> nome e telefone dos barbeiros.
          </li>
        </Lista>
      </Secao>

      <Secao {...secao("clientes")}>
        <p>
          Quem marca pelo link, ou é cadastrado pela barbearia, tem estes dados
          guardados na conta dela:
        </p>
        <Lista>
          <li>
            nome e telefone. Na agenda interna, o telefone pode faltar;
          </li>
          <li>nome de quem será atendido, quando é outra pessoa;</li>
          <li>
            agendamentos: serviço, barbeiro, dia, hora, preço, situação e
            observação;
          </li>
          <li>compras registradas na barbearia.</li>
        </Lista>
        <p>
          Cada barbearia só vê os próprios clientes. Na página pública de
          agendamento, quem digita um telefone já cadastrado vê o primeiro nome
          e a inicial do sobrenome, para não precisar digitar de novo. Os
          horários ocupados aparecem sem nome.
        </p>
        <p>
          É cliente de uma barbearia e quer ver, corrigir ou apagar seus dados?
          Fale com ela. Se não conseguir, fale com a gente e nós a acionamos.
        </p>
      </Secao>

      <Secao {...secao("para-que")}>
        <p>Cada uso tem uma base na LGPD (art. 7º):</p>
        <Lista>
          <li>
            <strong>Criar a conta, dar acesso, cobrar e dar suporte:</strong>{" "}
            execução do contrato.
          </li>
          <li>
            <strong>Marcar horário e atender o cliente:</strong> definido pela
            barbearia, em geral o atendimento que o próprio cliente pediu.
          </li>
          <li>
            <strong>Proteger o sistema e corrigir falhas:</strong> legítimo
            interesse.
          </li>
          <li>
            <strong>Guardar registros de pagamento e de acesso:</strong>{" "}
            obrigação legal e defesa de direitos.
          </li>
          <li>
            <strong>
              Lembrar preferências no navegador e avisar no celular ou no
              WhatsApp:
            </strong>{" "}
            consentimento, que você pode retirar quando quiser.
          </li>
        </Lista>
        <p>
          Para administrar o serviço, o BARBOS vê os dados de conta de cada
          barbearia, a situação do pagamento e totais de movimento. O painel
          administrativo não mostra a lista de clientes. Não tomamos decisões
          sobre pessoas por perfil automatizado.
        </p>
      </Secao>

      <Secao {...secao("fornecedores")}>
        <p>Não vendemos dados. Compartilhamos só com quem faz o sistema funcionar:</p>
        <Lista>
          <li>
            <strong>Supabase:</strong> banco de dados, login e e-mails de
            confirmação e de recuperação de senha.
          </li>
          <li>
            <strong>Vercel:</strong> hospedagem do sistema e do site.
          </li>
          <li>
            <strong>Asaas:</strong> pagamento dos planos. Os dados digitados na
            página de pagamento seguem a política do próprio Asaas.
          </li>
          <li>
            <strong>Serviço de notificação do seu navegador</strong> (Apple,
            Google, Mozilla ou Microsoft): entrega o aviso no celular, se
            ligado. O conteúdo vai cifrado.
          </li>
          <li>
            <strong>WhatsApp (Meta):</strong> quando alguém toca num botão de
            WhatsApp, que abre a conversa com uma mensagem pronta. E, se a
            barbearia ligar o aviso, para entregar a mensagem de agendamento
            novo, com o nome do cliente, o dia, a hora, o serviço e o barbeiro,
            e a de novidades do BARBOS.
          </li>
          <li>
            <strong>Autoridades:</strong> quando a lei ou uma ordem judicial
            exigir.
          </li>
        </Lista>
      </Secao>

      <Secao {...secao("fora")}>
        <p>
          O banco de dados fica no Brasil (São Paulo). Parte dos fornecedores
          tem sede e servidores em outros países, como os Estados Unidos, e
          alguns dados podem passar por lá. Isso acontece para prestar o
          serviço, conforme os artigos 33 a 36 da LGPD.
        </p>
      </Secao>

      <Secao {...secao("prazo")}>
        <Lista>
          <li>
            <strong>Conta, agenda, clientes, estoque e vendas:</strong> enquanto
            a conta existir, inclusive com o acesso pausado.
          </li>
          <li>
            <strong>Pedido de exclusão da conta:</strong> apagamos a barbearia,
            os dados registrados nela e o aceite dos termos.
          </li>
          <li>
            <strong>Pagamentos e convites:</strong> o registro fica depois da
            exclusão, sem ligação com a barbearia apagada quando possível, pelo
            prazo necessário para obrigações fiscais e defesa de direitos.
          </li>
          <li>
            <strong>Registros técnicos de acesso:</strong> pelo prazo que a lei
            exige e que cada fornecedor mantém.
          </li>
          <li>
            <strong>Aviso no celular:</strong> até você desligar ou o navegador
            cancelar.
          </li>
          <li>
            <strong>Aviso no WhatsApp:</strong> o número e o registro dos envios
            ficam enquanto a conta existir. Desmarcar as opções para as
            mensagens.
          </li>
        </Lista>
      </Secao>

      <Secao {...secao("seguranca")}>
        <p>
          A conexão é cifrada (HTTPS). O banco separa os dados de cada barbearia
          e recusa a leitura de uma pela outra. As chaves ficam só no servidor.
          Nenhum sistema é totalmente imune: se houver incidente com risco
          relevante, avisamos os afetados e a Autoridade Nacional de Proteção de
          Dados (ANPD).
        </p>
      </Secao>

      <Secao {...secao("direitos")}>
        <p>Pela LGPD (art. 18), você pode pedir:</p>
        <Lista>
          <li>confirmação de que tratamos seus dados, e uma cópia deles;</li>
          <li>correção do que estiver errado ou desatualizado;</li>
          <li>
            bloqueio ou exclusão do que for desnecessário ou estiver em
            desacordo com a lei;
          </li>
          <li>portabilidade dos dados;</li>
          <li>informação sobre com quem compartilhamos;</li>
          <li>
            retirada do consentimento e exclusão do que dependia dele;
          </li>
          <li>
            oposição a um uso com que você não concorda, quando a lei permitir.
          </li>
        </Lista>
        <p>
          Faça o pedido pelo e-mail ou pelo WhatsApp do começo desta página. Podemos pedir algo
          que confirme quem você é. Você também pode reclamar à{" "}
          <LinkDoTexto href="https://www.gov.br/anpd">ANPD</LinkDoTexto>.
        </p>
      </Secao>

      <Secao {...secao("menores")}>
        <p>
          A conta é para maiores de 18 anos. A barbearia pode atender crianças e
          adolescentes; nesse caso, o horário deve ser marcado pelo responsável,
          e basta o nome de quem será atendido.
        </p>
      </Secao>

      <Secao {...secao("cookies")}>
        <p>
          O que fica guardado no seu navegador, e como mudar a escolha, está na{" "}
          <LinkDoTexto href="/cookies">Política de Cookies</LinkDoTexto>.
        </p>
      </Secao>

      <Secao {...secao("mudancas")}>
        <p>
          Esta página traz sempre a versão em vigor, com a data. Mudança
          importante é avisada pelas notificações do sistema.
        </p>
      </Secao>
    </Documento>
  );
}
