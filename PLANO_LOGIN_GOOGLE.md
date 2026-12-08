# Plano de Evolução: Autenticação com Google (Gmail) no AgendaLab

> **Status:** Implementado (Login exclusivo via Google Institucional `@enova.educacao.ba.gov.br` + Exceções + ADM)  
> **Resultado:** O login tradicional por usuário/senha (`@labschool.app`), o modal de *"Esqueci minha senha"* via WhatsApp e as rotas `/change-password`, `/senhas` e `/api/users/reset-password` foram completamente removidos. Agora o acesso é validado no servidor via `/api/auth/google-session` com vínculo inteligente ao cadastro SIGEduc e contas legadas.

---

## 1. Visão Geral e Decisões de Arquitetura

Para garantir segurança escolar (evitando que alunos ou usuários externos reservem laboratórios) e uma transição sem interrupções para os docentes, a arquitetura definida segue 3 pilares:

1. **Modo Híbrido de Autorização:**
   - **Gmail Pré-Autorizado:** O Coordenador cadastra/importa previamente os Gmails dos professores (e secretários). Quando o docente clica em *"Entrar com Google"*, o sistema reconhece o e-mail e libera o acesso imediatamente ao `/dashboard`.
   - **Gmail Não Listado (`Pendente de Aprovação`):** Caso um professor faça login com um Gmail que ainda não estava pré-cadastrado, o Firebase autentica a conta Google, mas o sistema cria um registro com `status: "pending"` e exibe uma tela cordial informando que o acesso aguarda liberação pela Coordenação ou Secretaria.
2. **Aprovação com 1 Clique por Coordenador e Secretaria:**
   - Seguindo a mesma hierarquia já consolidada em `/senhas` (`src/lib/password-reset-policy.ts`):
     - **Coordenador (`admin`)** pode aprovar solicitações pendentes atribuindo papel de `professor` ou `secretario`, ou recusar/bloquear.
     - **Secretaria (`secretario`)** pode aprovar solicitações pendentes atribuindo apenas o papel de `professor`, agilizando o dia a dia sem sobrecarregar o coordenador.
3. **Coexistência Durante a Transição + Preservação de Histórico:**
   - Na tela de login (`/`), o botão **"Entrar com Google"** ficará em destaque no topo, mantendo o login tradicional (`usuário/matrícula + senha`) logo abaixo durante a fase de coleta e adaptação dos professores.
   - Ao autorizar ou aprovar um Gmail, ele será vinculado ao **nome oficial do professor** (`name`) já utilizado nas coleções `schedules`, `custom_quotas` e `logs`, preservando 100% das reservas, cotas personalizadas e posição no Ranking Geral.

---

## 2. Pré-requisitos de Infraestrutura (Firebase Console & Vercel)

Antes de implementar o código, será necessário ativar no Console do Firebase:

1. **Ativar Provedor Google:**
   - Acessar *Firebase Console -> Authentication -> Sign-in method -> Add new provider -> Google*.
   - Habilitar o provedor, informar o nome público do projeto (`AgendaLab`) e o e-mail de suporte do projeto.
2. **Domínios Autorizados:**
   - Em *Authentication -> Settings -> Authorized domains*, garantir que estão listados:
     - `localhost` (para testes locais)
     - O domínio de produção da Vercel (ex: `agendador-labs.vercel.app` ou domínio customizado).
3. **OAuth Consent Screen (Google Cloud Console, se aplicável):**
   - Manter escopos básicos padrão (`email`, `profile`, `openid`), evitando exigir verificação complexa de app no Google.

---

## 3. Evolução do Modelo de Dados no Firestore

### 3.1. Coleção `users/{uid}` (Campos Adicionais)
Manter compatibilidade com documentos existentes e suportar novos atributos:
- `name`: `string` — Nome oficial do docente/funcionário (usado em cotas, reservas e ranking).
- `role`: `"admin" | "secretario" | "professor"` — Papel no sistema.
- `status`: `"active" | "pending" | "blocked"` (fallback para documentos antigos sem o campo: `"active"`).
- `email`: `string` — E-mail real do Google (ex: `prof.maria@gmail.com`) ou sintético (`maria.silva@labschool.app`).
- `authProvider`: `"google" | "password"` (fallback: `"password"`).
- `photoURL?`: `string` — Avatar opcional da conta Google.
- `mustChangePassword`: `boolean` — Sempre `false` para contas que entram exclusivamente via Google; mantido apenas para contas com senha tradicional.
- `requestedAt?` / `approvedAt?` / `approvedBy?`: Metadados de auditoria da aprovação.

### 3.2. Coleção `allowed_emails/{emailLower}` (Nova Whitelist por Gmail)
*Recomendação:* criar uma coleção dedicada `allowed_emails` (ou estender `allowed_users` usando o e-mail normalizado em minúsculas como ID do documento, ex: `allowed_emails/joao.silva@gmail.com`) para não colidir com o login sintético por matrícula:
- `email`: `string` (`trim().toLowerCase()`)
- `name`: `string` (Nome oficial do professor na escola)
- `role`: `"professor" | "secretario"`
- `createdAt`: `Timestamp`
- `createdBy`: `string`

### 3.3. Atualização nas Regras (`firestore.rules`)
- **Permitir leitura individual** em `allowed_emails/{email}` para usuários autenticados (após o popup do Google retornar o e-mail) checarem se já estão na lista autorizada.
- **Exigir `status == 'active'` (ou ausente, para legado)** nas regras de `schedules` (`create`/`update`/`delete`) e `logs` (`create`) — garantindo que um usuário com `status == "pending"` nunca consiga gravar reservas diretamente via SDK no Firestore mesmo antes da aprovação.
- **Permitir que `isStaff()`** (`admin` ou `secretario`) liste usuários pendentes e aprove contas com `role == 'professor'` (e apenas `isAdmin()` aprove `role == 'secretario'` ou bloqueie/exclua).

---

## 4. Fluxo Passo a Passo de Autenticação (`/` e `AuthContext`)

1. **Clique em "Entrar com Google" (`signInWithPopup(auth, googleProvider)`):**
   - Utilizar `prompt: "select_account"` no `GoogleAuthProvider` para facilitar caso o usuário tenha mais de um Gmail conectado no celular/PC.
   - Nota Mobile/PWA: prever fallback para `signInWithRedirect` caso o navegador bloqueie popups em dispositivos iOS/PWA standalone.
2. **Verificação pós-login Google (`uid` e `email` retornados):**
   - **Caso 1:** Já existe `users/{uid}`:
     - Se `status === "active"` (ou ausente): entra direto no `/dashboard`.
     - Se `status === "pending"`: mostra tela/banner *"Acesso aguardando aprovação pela Coordenação ou Secretaria"* com botão de **"Sair / Trocar conta"**.
     - Se `status === "blocked"`: exibe aviso de acesso revogado e faz `signOut`.
   - **Caso 2:** `users/{uid}` ainda **não** existe:
     - Consulta `doc(db, "allowed_emails", emailLower)`.
     - **2A — Encontrado na whitelist:** Cria `users/{uid}` com `{ name: allowedData.name, email: emailLower, role: allowedData.role, status: "active", mustChangePassword: false, authProvider: "google" }`, remove `allowed_emails/{emailLower}`, grava log `"user_google_auto_activated"` e redireciona para `/dashboard`.
     - **2B — Não encontrado na whitelist:** Cria `users/{uid}` com `{ name: firebaseUser.displayName || emailLower, email: emailLower, role: "professor", status: "pending", mustChangePassword: false, authProvider: "google", requestedAt: serverTimestamp() }`, grava log `"user_google_pending_request"` e exibe a tela de *"Aguardando aprovação"*.
3. **Atualização do `AuthContext.tsx`:**
   - Incluir `status?: "active" | "pending" | "blocked"` e `email?: string` em `AppUser`.
   - Bloquear acesso a `/dashboard`, `/admin`, `/senhas` e `/change-password` caso `user.status !== "active"`, redirecionando automaticamente para a tela de status pendente.

---

## 5. Painel de Gestão de Gmails e Aprovações (`/admin` e `/senhas`)

1. **Cadastro de Gmails Autorizados no `/admin`:**
   - Aba dedicada ou opção no formulário de pré-cadastro para inserir **Nome Completo + Gmail** (individual ou colando uma lista de `Nome, email@gmail.com`).
   - Facilita vincular os Gmails coletados pelo coordenador antes mesmo dos professores tentarem o primeiro acesso.
2. **Fila de "Solicitações de Acesso Pendentes (Google)":**
   - Visível para **Coordenador (`/admin`)** e **Secretaria** (podendo integrar na página de gestão de acessos / `/senhas` renomeada ou em seção própria acessível a ambos).
   - Para cada solicitação pendente:
     - Exibe **Nome do Google**, **Gmail** e data/hora do pedido.
     - Campo editável / autocomplete **Nome Oficial do Professor na Escola** (sugerindo nomes já existentes em `allowed_users`, `schedules` ou `custom_quotas` para evitar duplicidade de nomes no ranking).
     - Seletor de perfil (`professor` para Secretaria/Coordenador; `secretario` apenas para Coordenador).
     - Botões: **Aprovar com 1 Clique** e **Recusar/Remover**.

---

## 6. Preservação de Reservas Antigas e Cotas

- **Cotas e Ranking:** Em `src/app/dashboard/page.tsx` e `src/app/logs/page.tsx`, a contabilização já usa `professorName.trim().toLowerCase()`. Garantindo que na aprovação o campo `users/{uid}.name` receba o mesmo nome oficial que o professor já usava antes, **todas as cotas personalizadas e o histórico do ranking são mantidos automaticamente**.
- **Cancelamento de Reservas Legadas:** Se um professor tinha uma reserva feita pela conta antiga (`professorId` antigo) e passar a logar com o Google (`uid` novo), ajustar a condição `canCancel` no `/dashboard` e nas `firestore.rules` (ou criar um botão opcional de migração de conta por nome no servidor) para que o mesmo `professorName` oficial também possa gerenciar suas próprias reservas da transição, ou migrar `professorId` em lote via API Admin quando desejar aposentar o login por senha.

---

## 7. Roteiro de Implementação (Quando os Gmails Estiverem Prontos)

- [ ] **Etapa 1 — Configuração Firebase:** Ativar Google Sign-In no Firebase Console e configurar domínios autorizados.
- [ ] **Etapa 2 — Regras e Contexto:** Atualizar `firestore.rules` (coleção `allowed_emails` + checagem de `status == 'active'`) e `src/contexts/AuthContext.tsx`.
- [ ] **Etapa 3 — Tela de Login (`/`):** Adicionar botão **"Entrar com Google"**, fluxo híbrido (whitelist vs. pendente) e tela de espera para contas pendentes, mantendo o login tradicional como fallback.
- [ ] **Etapa 4 — Painel de Aprovação e Importação:** Adicionar cadastro/importação de Gmails no `/admin` e fila de aprovação 1-clique para Coordenador e Secretaria, registrando todas as aprovações em `logs`.
- [ ] **Etapa 5 — Limpeza Gradual (Opcional Futuro):** Quando 100% dos docentes estiverem usando Gmail, ocultar ou descontinuar o modal de *"Esqueci minha senha"* via WhatsApp e o login por matrícula/senha.
