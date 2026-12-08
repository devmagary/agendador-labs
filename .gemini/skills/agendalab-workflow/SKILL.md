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

## 1. Protocolo Obrigatório Pós-Alteração (Build -> Test -> Commit -> Push)

Sempre que concluir uma tarefa ou alteração de código/documentação no repositório `agendador-labs-main`, siga esta sequência estrita:

### Etapa A — Testes e Build
1. Rode a suíte de lógica de negócios:
   ```powershell
   node scripts/test_business_logic.mjs
   ```
2. Rode os testes de política Google OAuth e parser do SIGEduc:
   ```powershell
   npm run test:google-auth
   npm run test:sigeduc
   ```
3. Valide o build completo de produção do Next.js (TypeScript + ESLint + bundling):
   ```powershell
   npm run build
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
   - Artefatos temporários em `.agents/`, `.next/`, `.vercel/`

### Etapa C — Commit Semântico em Português & Push Automático
1. Adicione apenas os arquivos pertinentes com `git add ...`.
2. Crie um commit claro em português seguindo Conventional Commits:
   - `feat: ...` (nova funcionalidade)
   - `fix: ...` (correção de bug)
   - `style: ...` (ajuste visual sem mudar lógica)
   - `refactor: ...` (reorganização de código/componentes)
   - `docs: ...` (documentação, `README.md`, `AGENTS.md`, skills, planos)
   - `chore: ...` (configurações, `.gitignore`, scripts)
3. Envie imediatamente para o repositório remoto:
   ```powershell
   git push origin main
   ```
   - Caso haja atualização prévia no remoto, faça `git pull --rebase origin main` somente se não houver conflitos complexos, revalide testes/build e então dê `git push origin main`.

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
