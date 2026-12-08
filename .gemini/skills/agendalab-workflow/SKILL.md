---
name: agendalab-workflow
description: >-
  Runbook operacional oficial do AgendaLab cobrindo fluxo obrigatório de testes,
  build, commit e push automático para o GitHub, checklists de manutenção de
  laboratórios/regras e segurança Firebase.
---

# AgendaLab Operational Workflow & Maintenance Guide

Esta skill complementa o `AGENTS.md` e a skill `frontend-design-system`, padronizando o ciclo de desenvolvimento, verificação, versionamento Git e manutenção segura do **AgendaLab**.

---

## 1. Protocolo Obrigatório Pós-Alteração (Testes -> Build -> Commit -> Push)

Sempre que concluir uma tarefa ou alteração de código/documentação no repositório `agendador-labs-main` (por padrão na branch `staging`), siga esta sequência estrita:

### Etapa A — Testes e Build
1. Rode todas as suítes unitárias e de políticas:
   ```powershell
   npm run test:unit
   ```
   *(Inclui `test:logic`, `test:sigeduc`, `test:google-auth` e `test:staging`.)*
2. Rode verificação estrita de tipos e lint:
   ```powershell
   npm run typecheck
   npm run lint
   ```
3. Valide o build completo de produção do Next.js:
   ```powershell
   npm run build
   ```
4. Rode os testes E2E + acessibilidade WCAG (quando alterar UI/rotas/fluxos):
   ```powershell
   npm run test:e2e
   ```
   - Em caso de dúvida por cache antigo do Next.js no Windows, limpe `.next` antes de rodar `npm run build`.
   - **Nunca** prossiga para commit/push se qualquer teste ou o `npm run build` falhar.

### Etapa B — Auditoria de Git e Segurança
1. Verifique os arquivos modificados e não rastreados:
   ```powershell
   git status --short
   git diff --stat
   ```
2. Confirme que **nenhum** arquivo sensível está sendo versionado:
   - `.env`, `.env.local`, `serviceAccount*.json`
   - `professores.pdf` ou exportações `.xlsx`
   - Artefatos temporários em `.agents/`, `.next/`, `.vercel/`, `playwright-report/`, `test-results/`

### Etapa C — Commit Semântico em Português & Push Automático
1. Adicione apenas os arquivos pertinentes com `git add ...`.
2. Crie um commit claro em português seguindo Conventional Commits:
   - `feat: ...` (nova funcionalidade)
   - `fix: ...` (correção de bug)
   - `style: ...` (ajuste visual sem mudar lógica)
   - `refactor: ...` (reorganização de código/componentes)
   - `docs: ...` (documentação, `README.md`, `AGENTS.md`, skills, planos)
   - `chore: ...` (configurações, `.gitignore`, scripts)
3. Envie imediatamente para a branch de homologação `staging` (e promova para `main` via Pull Request após o GitHub Actions validar):
   ```powershell
   git push origin staging
   ```
   - Caso haja atualização prévia no remoto, faça `git pull --rebase origin staging` somente se não houver conflitos complexos, revalide testes/build e então dê `git push origin staging`.

---

## 2. Checklist: Adicionando ou Alterando um Laboratório

Sempre que um laboratório for adicionado, renomeado ou tiver a cor alterada, verifique **todos** estes pontos para manter 100% de paridade entre rotas:

1. **`src/constants/laboratories.ts`**: Atualizar `Laboratory`/`LabId`, `LAB_IDS`, `LABORATORIES_CONFIG` e `LABORATORIES`.
2. **`src/app/dashboard/page.tsx`**: Estado inicial `quotaPerLab` e leitura no listener `settings/general`.
3. **`src/app/admin/page.tsx`**:
   - Interface `CustomQuotaDoc`
   - Estados `labQuotasInput`, `savedLabQuotas`, `customLabQuotasInput`
   - Verificação `isSettingsDirty`
   - Validação e gravação em `handleSaveSettings` e `handleSaveCustomQuota`
   - Cards de input em **Cotas Isoladas por Laboratório** (Geral e Cotas Personalizadas) e badges na tabela de exceções.
4. **`src/app/logs/page.tsx`**: Verificar se a agregação por laboratório no Ranking Geral e nas colunas de exportação `.xlsx` reflete o novo laboratório automaticamente/corretamente.
5. **Documentação & Metadados**:
   - `public/manifest.json` (descrição PWA)
   - `README.md`
   - `.gemini/skills/frontend-design-system/SKILL.md`
   - `AGENTS.md`

---

## 3. Regras de Segurança e Firebase

- **Client vs. Admin SDK**:
  - Cliente (`src/lib/firebase.ts`) só acessa coleções permitidas por `firestore.rules`.
  - Operações privilegiadas de usuário e vínculo de sessão Google (`POST /api/auth/google-session`, sincronização SIGEduc) ficam em Route Handlers (`src/app/api/...`) usando `src/lib/firebase-admin.ts` com `export const runtime = "nodejs"`.
- **Auditoria Imutável (`logs`)**:
  - A coleção `logs` bloqueia `update` e `delete` em `firestore.rules`. Toda nova ação administrativa deve gravar um documento em `logs` contendo `professorId`, `professorName`, `action`, `performedBy`, `details` e `timestamp`.
- **Normalização de Nomes e Logins**:
  - O cálculo de cotas e o ranking comparam `professorName` normalizado (`trim().toLowerCase()`). Sempre preserve a correspondência do `professorName` ao integrar novos fluxos de autenticação (como Google OAuth).
