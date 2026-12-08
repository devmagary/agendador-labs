import { expect, type Page } from "@playwright/test";

export type MockRole = "professor" | "secretario" | "admin";

export async function injectE2EUser(page: Page, role: MockRole = "professor") {
  const namesByRole: Record<MockRole, { uid: string; name: string; email: string }> = {
    professor: {
      uid: "e2e-prof-1",
      name: "Prof. Ana Silva",
      email: "ana.silva@enova.educacao.ba.gov.br",
    },
    secretario: {
      uid: "e2e-sec-1",
      name: "Secretaria Escolar Teste",
      email: "secretaria@enova.educacao.ba.gov.br",
    },
    admin: {
      uid: "e2e-admin-1",
      name: "Coordenação Teste",
      email: "coordenacao@enova.educacao.ba.gov.br",
    },
  };

  const payload = {
    ...namesByRole[role],
    role,
    authProvider: "google",
  };

  await page.addInitScript((userJson) => {
    window.localStorage.setItem("agendalab-e2e-user", userJson);
  }, JSON.stringify(payload));
}

export async function setThemeMode(page: Page, mode: "light" | "dark") {
  await page.addInitScript((theme) => {
    window.localStorage.setItem("agendalab-theme", theme);
  }, mode);
}

export async function assertNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected: scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

export function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  return errors;
}
