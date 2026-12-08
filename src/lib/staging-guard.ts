export const STAGING_READ_ONLY_MESSAGE =
  "Ambiente de Homologação (Staging) em modo somente leitura: alterações não são gravadas no banco de dados da escola.";

export type EnvLike = Record<string, string | undefined>;

/**
 * Checks build/server environment flags for Vercel Preview or explicit staging read-only mode.
 */
export function isStagingReadOnlyEnv(env: EnvLike = process.env): boolean {
  return (
    env.VERCEL_ENV === "preview" ||
    env.NEXT_PUBLIC_VERCEL_ENV === "preview" ||
    env.NEXT_PUBLIC_STAGING_READ_ONLY === "true"
  );
}

/**
 * Detects Vercel preview hostnames while excluding the primary production domain.
 */
export function isStagingPreviewHostname(hostname?: string): boolean {
  if (!hostname) return false;
  const normalized = hostname.trim().toLowerCase();
  if (!normalized || normalized === "agendador-labs.vercel.app") {
    return false;
  }
  return normalized.endsWith(".vercel.app");
}

/**
 * Resolves whether client-side Firestore/API writes must be blocked.
 * Supports `?stagingPreview=1` only on local development/test hosts so E2E
 * suites can validate the staging guard deterministically.
 */
export function isStagingReadOnlyClient(
  env: EnvLike = process.env,
  locationLike?: { hostname?: string; search?: string }
): boolean {
  if (isStagingReadOnlyEnv(env)) {
    return true;
  }

  const loc =
    locationLike ?? (typeof window !== "undefined" ? window.location : undefined);
  if (!loc) {
    return false;
  }

  const hostname = loc.hostname?.trim().toLowerCase() ?? "";
  if (isStagingPreviewHostname(hostname)) {
    return true;
  }

  if (
    (hostname === "localhost" || hostname === "127.0.0.1") &&
    typeof loc.search === "string"
  ) {
    const params = new URLSearchParams(loc.search);
    if (params.get("stagingPreview") === "1") {
      return true;
    }
  }

  return false;
}

/**
 * Blocks accidental write operations when running in Staging/Preview.
 * Returns true if the write was blocked.
 */
export function blockWriteIfStaging(
  notify?: (message: string) => void
): boolean {
  if (!isStagingReadOnlyClient()) {
    return false;
  }

  if (notify) {
    notify(STAGING_READ_ONLY_MESSAGE);
  } else if (typeof window !== "undefined" && typeof window.alert === "function") {
    window.alert(STAGING_READ_ONLY_MESSAGE);
  }

  return true;
}
