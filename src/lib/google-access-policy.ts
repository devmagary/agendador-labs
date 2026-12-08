/**
 * Política pura de controle de acesso por Google OAuth no AgendaLab.
 * Sem dependências externas para permitir testes unitários diretos via Node.js.
 */

export type AppRole = "professor" | "secretario" | "admin";

export const DEFAULT_ALLOWED_EMAIL_DOMAINS = ["enova.educacao.ba.gov.br"] as const;

export type GoogleAccessReason =
  | "admin_env"
  | "exception_allowlist"
  | "institutional_domain"
  | "unauthorized_domain";

export interface GoogleAccessEvaluation {
  allowed: boolean;
  email: string;
  reason: GoogleAccessReason;
  role: AppRole | null;
}

export function normalizeEmail(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const normalized = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function parseCsvEmailList(raw: string | undefined): string[] {
  if (!raw) return [];
  const items = raw
    .split(/[,\n;\s]+/)
    .map((item) => normalizeEmail(item))
    .filter((item) => Boolean(item) && item.includes("@"));
  return Array.from(new Set(items));
}

export function parseAllowedDomains(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) {
    return [...DEFAULT_ALLOWED_EMAIL_DOMAINS];
  }
  const domains = raw
    .split(/[,\n;\s]+/)
    .map((item) => normalizeEmail(item).replace(/^@+/, ""))
    .filter(Boolean);

  return domains.length > 0
    ? Array.from(new Set(domains))
    : [...DEFAULT_ALLOWED_EMAIL_DOMAINS];
}

export function normalizeAppRole(value: unknown): AppRole | null {
  if (value === "admin" || value === "secretario" || value === "professor") {
    return value;
  }
  return null;
}

export function isAdminEmail(
  email: string | null | undefined,
  adminEmailsRaw: string | undefined = process.env.ADMIN_EMAILS
): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return parseCsvEmailList(adminEmailsRaw).includes(normalized);
}

export function isInstitutionalEmail(
  email: string | null | undefined,
  allowedDomainsRaw: string | undefined = process.env.ALLOWED_EMAIL_DOMAINS
): boolean {
  const normalized = normalizeEmail(email);
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex <= 0) return false;
  const domain = normalized.slice(atIndex + 1);
  if (!domain) return false;
  return parseAllowedDomains(allowedDomainsRaw).includes(domain);
}

export function evaluateGoogleAccess(params: {
  email: string | null | undefined;
  exceptionRole?: unknown;
  adminEmailsRaw?: string;
  allowedDomainsRaw?: string;
}): GoogleAccessEvaluation {
  const email = normalizeEmail(params.email);
  if (!isValidEmailFormat(email)) {
    return {
      allowed: false,
      email,
      reason: "unauthorized_domain",
      role: null,
    };
  }

  if (isAdminEmail(email, params.adminEmailsRaw)) {
    return {
      allowed: true,
      email,
      reason: "admin_env",
      role: "admin",
    };
  }

  const normalizedExceptionRole = normalizeAppRole(params.exceptionRole);
  if (normalizedExceptionRole) {
    return {
      allowed: true,
      email,
      reason: "exception_allowlist",
      role: normalizedExceptionRole,
    };
  }

  if (isInstitutionalEmail(email, params.allowedDomainsRaw)) {
    return {
      allowed: true,
      email,
      reason: "institutional_domain",
      role: "professor",
    };
  }

  return {
    allowed: false,
    email,
    reason: "unauthorized_domain",
    role: null,
  };
}

export function pickHighestRole(
  ...roles: Array<unknown>
): AppRole {
  const normalized = roles
    .map((r) => normalizeAppRole(r))
    .filter((r): r is AppRole => r !== null);
  if (normalized.includes("admin")) return "admin";
  if (normalized.includes("secretario")) return "secretario";
  return "professor";
}
