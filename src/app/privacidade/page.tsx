import type { Metadata } from "next";
import { LegalPageShell } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Política de Privacidade • AgendaLab",
  description:
    "Política de Privacidade do AgendaLab — Sistema de gestão e agendamento de laboratórios do CETEP Recôncavo II Alberto Torres.",
};

export default function PrivacidadePage() {
  return (
    <LegalPageShell
      badge="Documento Institucional"
      title="Política de Privacidade"
      subtitle="Transparência sobre como o AgendaLab coleta, utiliza e protege as informações dos servidores vinculados ao CETEP Recôncavo II Alberto Torres."
      lastUpdated="08 de dezembro de 2026"
      activePage="privacidade"
    >
      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          1. Escopo e Responsável pelo Tratamento
        </h2>
        <p>
          O <strong>AgendaLab</strong> (<code>https://agendador-labs.vercel.app</code>) é uma
          aplicação web institucional voltada à gestão e ao agendamento compartilhado dos
          laboratórios escolares do <strong>CETEP Recôncavo II Alberto Torres</strong>{" "}
          (Cruz das Almas – BA). Esta política descreve de forma objetiva quais dados pessoais são
          tratados exclusivamente para viabilizar reservas, controle de cotas e auditoria interna.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          2. Dados Coletados via Login com o Google
        </h2>
        <p>
          O acesso autenticado ao AgendaLab é feito por meio do Google OAuth (Firebase
          Authentication), solicitando apenas as informações básicas de identificação de conta:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Nome de exibição e foto de perfil:</strong> utilizados para identificar o
            servidor na interface do painel e nos cartões de agendamento.
          </li>
          <li>
            <strong>Endereço de e-mail institucional ou autorizado:</strong> utilizado para validar
            a permissão de acesso (domínio <code>@enova.educacao.ba.gov.br</code> ou conta
            previamente liberada em caráter de exceção pela Coordenação).
          </li>
        </ul>
        <p>
          O AgendaLab <strong>não solicita nem acessa</strong> e-mails do Gmail, arquivos do Google
          Drive, agenda pessoal do Google Calendar, contatos ou qualquer outro serviço privado da
          sua conta Google.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          3. Dados Operacionais e Registros Escolares
        </h2>
        <p>
          Para o funcionamento das reservas e preservação do histórico administrativo, o sistema
          também mantém:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            Vínculo cadastral e perfil de acesso (<code>professor</code>,{" "}
            <code>secretario</code> ou <code>admin</code>), que pode ser sincronizado com a lista
            pública de servidores da escola no SIGEduc BA.
          </li>
          <li>
            Registros de agendamentos (laboratório, data, turno, aulas selecionadas e recurso de
            TV) e registros imutáveis de auditoria (criação, cancelamento, alterações de regras e
            alterações de vínculo).
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          4. Finalidade, Visibilidade e Compartilhamento
        </h2>
        <p>
          Os dados são empregados exclusivamente para organizar o uso dos seis laboratórios
          escolares (LabTec, Manutec, Robótica, Biologia / Análise, Nutrição e Segurança do
          Trabalho), evitar choques de horário, calcular cotas semanais e manter transparência
          administrativa.
        </p>
        <p>
          O nome do professor responsável pela reserva e os respectivos horários ficam visíveis no{" "}
          <strong>Painel Público</strong> (<code>/calendario</code>) e no{" "}
          <strong>Histórico</strong> (<code>/logs</code>) para consulta da comunidade escolar.
          Endereços de e-mail completos e configurações administrativas permanecem restritos aos
          usuários autenticados conforme as regras de segurança do banco de dados. Nenhum dado é
          vendido, cedido ou utilizado para publicidade.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          5. Armazenamento e Segurança
        </h2>
        <p>
          As informações são armazenadas na infraestrutura em nuvem do{" "}
          <strong>Google Firebase</strong> (Authentication e Cloud Firestore) com comunicação
          criptografada via HTTPS e regras de acesso baseadas em papéis validados no servidor.
          O tema de interface (claro/escuro) é salvo apenas localmente no navegador via{" "}
          <code>localStorage</code>.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          6. Direitos do Titular e Contato
        </h2>
        <p>
          Servidores podem solicitar revisão de vínculo cadastral, correção de nome de exibição,
          remoção de autorização de exceção ou exclusão de conta diretamente junto à{" "}
          <strong>Coordenação Geral / Direção do CETEP Recôncavo II Alberto Torres</strong>, ou
          pelo e-mail institucional da coordenação responsável pela plataforma.
        </p>
      </section>
    </LegalPageShell>
  );
}
