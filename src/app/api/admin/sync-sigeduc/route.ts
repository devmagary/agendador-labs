import { NextResponse } from "next/server";
import type { DecodedIdToken } from "firebase-admin/auth";
import {
  AdminConfigError,
  getAdminAuth,
  getAdminFirestore,
} from "@/lib/firebase-admin";
import { runSigeducSyncIfNeeded } from "@/lib/sigeduc-firestore-sync";
import { isAdminEmail } from "@/lib/google-access-policy";
import { isStagingReadOnlyEnv, STAGING_READ_ONLY_MESSAGE } from "@/lib/staging-guard";

export const runtime = "nodejs";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

function errorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : "";
  }
  return "";
}

function isInvalidTokenError(code: string): boolean {
  return [
    "auth/id-token-expired",
    "auth/id-token-revoked",
    "auth/invalid-id-token",
    "auth/argument-error",
    "auth/invalid-credential",
  ].includes(code);
}

/**
 * POST /api/admin/sync-sigeduc
 *
 * Força a sincronização imediata com o relatório público do SIGEduc BA
 * (CETEP Alberto Torres). Exclusivo para usuários com papel `admin`.
 */
export async function POST(request: Request) {
  if (isStagingReadOnlyEnv()) {
    return json(
      { error: STAGING_READ_ONLY_MESSAGE, code: "STAGING_READ_ONLY" },
      403
    );
  }
  try {
    const authorization = request.headers.get("authorization") ?? "";
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    if (!token) {
      return json(
        { error: "Sessão não informada. Entre novamente.", code: "UNAUTHENTICATED" },
        401
      );
    }

    let adminAuth: ReturnType<typeof getAdminAuth>;
    let adminDb: ReturnType<typeof getAdminFirestore>;
    try {
      adminAuth = getAdminAuth();
      adminDb = getAdminFirestore();
    } catch (error) {
      if (error instanceof AdminConfigError) {
        return json(
          {
            error: `Serviço indisponível: ${error.message}`,
            code: "NOT_CONFIGURED",
          },
          503
        );
      }
      throw error;
    }

    let decoded: DecodedIdToken;
    try {
      decoded = await adminAuth.verifyIdToken(token, true);
    } catch (error) {
      if (isInvalidTokenError(errorCode(error))) {
        return json(
          { error: "Sessão inválida ou expirada. Entre novamente.", code: "UNAUTHENTICATED" },
          401
        );
      }
      throw error;
    }

    const callerSnap = await adminDb.doc(`users/${decoded.uid}`).get();
    const caller = callerSnap.exists ? callerSnap.data() : null;
    const hasAdminAccess = caller?.role === "admin" || isAdminEmail(decoded.email);
    if (!hasAdminAccess) {
      return json(
        { error: "Apenas a Coordenação (admin) pode sincronizar com o SIGEduc.", code: "FORBIDDEN" },
        403
      );
    }

    const callerName =
      typeof caller?.name === "string" && caller.name.trim()
        ? caller.name.trim()
        : decoded.name || "Coordenador";

    const result = await runSigeducSyncIfNeeded({
      force: true,
      triggeredBy: {
        uid: decoded.uid,
        name: callerName,
        role: "admin",
      },
    });

    return json({ ok: true, ...result });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Não foi possível consultar o portal do SIGEduc agora.";
    console.error("[admin/sync-sigeduc] Erro na sincronização:", error);
    return json({ error: message, code: "SYNC_FAILED" }, 502);
  }
}
