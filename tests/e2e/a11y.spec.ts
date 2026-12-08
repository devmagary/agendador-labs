import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { injectE2EUser, setThemeMode, type MockRole } from "./helpers";

interface RouteAuditCase {
  path: string;
  role?: MockRole;
}

const ROUTES: RouteAuditCase[] = [
  { path: "/" },
  { path: "/calendario" },
  { path: "/logs" },
  { path: "/privacidade" },
  { path: "/termos" },
  { path: "/dashboard", role: "professor" },
  { path: "/admin", role: "admin" },
];

for (const theme of ["light", "dark"] as const) {
  test.describe(`WCAG 2.1 AA Accessibility Audit (${theme})`, () => {
    for (const route of ROUTES) {
      test(`${route.path} (${route.role ?? "public"}) passes critical WCAG checks`, async ({
        page,
      }) => {
        await setThemeMode(page, theme);
        if (route.role) {
          await injectE2EUser(page, route.role);
        }

        await page.goto(route.path);
        await page.waitForLoadState("networkidle").catch(() => {});

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();

        const critical = results.violations.filter((v) => v.impact === "critical");
        const serious = results.violations.filter((v) => v.impact === "serious");

        const strictZeroSeriousRoutes = new Set([
          "/",
          "/calendario",
          "/dashboard",
          "/privacidade",
          "/termos",
        ]);
        if (strictZeroSeriousRoutes.has(route.path)) {
          expect(
            serious,
            `Serious WCAG violations on ${route.path} (${theme}): ${JSON.stringify(
              serious.map((v) => ({ id: v.id, help: v.help, count: v.nodes.length })),
              null,
              2
            )}`
          ).toEqual([]);
        } else if (serious.length > 0) {
          console.warn(
            `[a11y:${theme}:${route.path}] serious violations:`,
            serious.map((v) => `${v.id} (${v.nodes.length})`)
          );
        }

        expect(
          critical,
          `Critical WCAG violations on ${route.path} (${theme}): ${JSON.stringify(
            critical.map((v) => ({ id: v.id, help: v.help, count: v.nodes.length })),
            null,
            2
          )}`
        ).toEqual([]);
      });
    }
  });
}
