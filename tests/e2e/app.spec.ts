import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  injectE2EUser,
  setThemeMode,
  trackPageErrors,
} from "./helpers";
import { STAGING_READ_ONLY_MESSAGE } from "../../src/lib/staging-guard";

test.describe("AgendaLab E2E Smoke & Critical Flows", () => {
  test("public routes render cleanly without uncaught errors or overflow", async ({
    page,
  }) => {
    const pageErrors = trackPageErrors(page);

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "AgendaLab" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Entrar com o Google/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Painel Público/i }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Histórico/i }).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.goto("/calendario");
    await expect(page.getByRole("button", { name: /LabTec/i }).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.goto("/logs");
    await expect(
      page.getByRole("heading", { name: /Histórico e Ranking/i })
    ).toBeVisible();
    await page.getByRole("button", { name: /Ranking Geral/i }).click();
    await expect(
      page.getByRole("heading", { name: /Classificação Geral de Utilização/i })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.goto("/privacidade");
    await expect(page.getByRole("heading", { name: /Política de Privacidade/i })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.goto("/termos");
    await expect(page.getByRole("heading", { name: /Termos de Uso/i })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    expect(pageErrors).toEqual([]);
  });

  test("theme toggle switches between light and dark modes", async ({ page }) => {
    await setThemeMode(page, "light");
    await page.goto("/");
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    const toggleButton = page.locator("button[aria-label*='Modo'], button[title*='Modo']").first();
    await toggleButton.click();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("staging preview mode displays banner and blocks scheduling writes", async ({
    page,
  }) => {
    await injectE2EUser(page, "professor");
    await page.goto("/dashboard?stagingPreview=1");

    await expect(page.getByTestId("staging-banner")).toBeVisible();
    await expect(
      page.getByText(/Prof\. Ana Silva/i).filter({ visible: true }).first()
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const skipTourButton = page.getByRole("button", { name: /^Pular$/i });
    await skipTourButton
      .waitFor({ state: "visible", timeout: 2000 })
      .then(() => skipTourButton.click())
      .catch(() => {});

    const dialogMessages: string[] = [];
    page.on("dialog", async (dialog) => {
      dialogMessages.push(dialog.message());
      await dialog.accept();
    });

    await page.getByRole("button", { name: /Manutec/i }).first().click();
    await page.getByRole("button", { name: /Aula 1/i }).first().click();

    const confirmBtn = page.getByRole("button", { name: /Confirmar Reserva/i });
    await confirmBtn.click();

    await expect
      .poll(() => dialogMessages.length)
      .toBeGreaterThan(0);
    expect(dialogMessages[0]).toContain(STAGING_READ_ONLY_MESSAGE);
  });

  test("admin route blocks professor role and guards staging writes for admin", async ({
    page,
  }) => {
    await injectE2EUser(page, "professor");
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/dashboard|\/$/);

    const adminContext = await page.context().browser()!.newContext();
    const adminPage = await adminContext.newPage();
    await injectE2EUser(adminPage, "admin");
    await adminPage.goto("/admin?stagingPreview=1");

    await expect(adminPage.getByTestId("staging-banner")).toBeVisible();
    await expect(
      adminPage.getByText(/Coordenação/i).filter({ visible: true }).first()
    ).toBeVisible();
    await assertNoHorizontalOverflow(adminPage);

    await adminPage.getByRole("button", { name: "6 aulas" }).click();
    const saveSettingsBtn = adminPage.getByRole("button", {
      name: /Salvar Novas Configurações/i,
    });
    await saveSettingsBtn.click();
    await expect(adminPage.getByText(STAGING_READ_ONLY_MESSAGE)).toBeVisible();

    await adminContext.close();
  });

  test("6-lab day and week overview switchers work cleanly on /calendario and /dashboard", async ({
    page,
  }) => {
    await page.goto("/calendario");
    await page.getByRole("button", { name: /Visão Geral \(Dia\)/i }).click();
    await expect(
      page.getByRole("heading", { name: /Visão Geral dos 6 Laboratórios/i })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole("button", { name: /Visão Geral \(Semana\)/i }).click();
    await expect(
      page.getByRole("heading", { name: /Visão Semanal dos 6 Laboratórios/i })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await injectE2EUser(page, "professor");
    await page.addInitScript(() => {
      window.localStorage.setItem("agendalab-tour-e2e-prof-1", "1");
    });
    await page.goto("/dashboard?stagingPreview=1");
    const skipTourBtn = page.getByRole("button", { name: /^Pular$/i });
    await skipTourBtn
      .waitFor({ state: "visible", timeout: 1000 })
      .then(() => skipTourBtn.click())
      .catch(() => {});

    await page.getByRole("button", { name: /Visão Geral \(Dia\)/i }).click();
    await expect(
      page.getByRole("heading", { name: /Visão Geral dos 6 Laboratórios/i })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole("button", { name: /Visão Geral \(Semana\)/i }).click();
    await expect(
      page.getByRole("heading", { name: /Visão Semanal dos 6 Laboratórios/i })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});
