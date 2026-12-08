import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { AdminConfigError, getAdminAuth, getAdminFirestore } from "@/lib/firebase-admin";
import {
  evaluateGoogleAccess,
  normalizeAppRole,
  normalizeEmail,
  pickHighestRole,
  type AppRole,
} from "@/lib/google-access-policy";
import {
  formatProperSchoolName,
  matchGoogleUserToRoster,
  normalizeText,
  type RosterCandidate,
} from "@/lib/google-matching";
import { isStagingReadOnlyEnv, STAGING_READ_ONLY_MESSAGE } from "@/lib/staging-guard";
import { runSigeducSyncIfNeeded } from "@/lib/sigeduc-firestore-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface GoogleSessionBody {
  confirmCandidateId?: string;
  useDefaultName?: boolean;
}

function isGenericLegacySystemAdmin(data: FirebaseFirestore.DocumentData): boolean {
  const username = typeof data.username === "string" ? data.username.trim().toLowerCase() : "";
  const name = typeof data.name === "string" ? normalizeText(data.name) : "";
  return username === "admin" || name === "coordenador geral";
}

function roleFromUnknown(role: unknown): AppRole {
  return normalizeAppRole(role) ?? "professor";
}

async function buildUnlinkedRosterCandidates(
  adminDb: FirebaseFirestore.Firestore,
  currentUid: string
): Promise<RosterCandidate[]> {
  const [usersSnap, allowedSnap, schedulesSnap, customQuotasSnap] = await Promise.all([
    adminDb.collection("users").get(),
    adminDb.collection("allowed_users").get(),
    adminDb.collection("schedules").get(),
    adminDb.collection("custom_quotas").get(),
  ]);

  const linkedGoogleNames = new Set<string>();
  const byNormName = new Map<string, RosterCandidate>();

  for (const userDoc of usersSnap.docs) {
    if (userDoc.id === currentUid) continue;
    const data = userDoc.data();
    if (isGenericLegacySystemAdmin(data)) continue;

    const rawName = typeof data.name === "string" ? data.name.trim() : "";
    const normName = normalizeText(rawName);
    if (!normName) continue;

    const email = typeof data.email === "string" ? normalizeEmail(data.email) : "";
    const isAlreadyGoogle =
      data.authProvider === "google" ||
      (Boolean(email) && !email.endsWith("@labschool.app"));

    if (isAlreadyGoogle) {
      linkedGoogleNames.add(normName);
      continue;
    }

    const role = roleFromUnknown(data.role);
    const username =
      typeof data.username === "string" && data.username.trim()
        ? data.username.trim().toLowerCase()
        : undefined;

    byNormName.set(normName, {
      id: `legacy:${userDoc.id}`,
      name: rawName,
      role,
      username,
      legacyUid: userDoc.id,
    });
  }

  for (const allowedDoc of allowedSnap.docs) {
    const data = allowedDoc.data();
    const docId = allowedDoc.id.trim().toLowerCase();
    const rawName = typeof data.name === "string" ? data.name.trim() : "";
    const normName = normalizeText(rawName);
    if (!normName || docId === "admin" || normName === "coordenador geral") continue;
    if (linkedGoogleNames.has(normName)) continue;

    const role = roleFromUnknown(data.role);
    const existing = byNormName.get(normName);
    if (existing) {
      existing.allowedDocId = allowedDoc.id;
      existing.username = existing.username ?? docId;
      existing.role = pickHighestRole(existing.role, role);
    } else {
      byNormName.set(normName, {
        id: `allowed:${allowedDoc.id}`,
        name: rawName,
        role,
        username: docId,
        allowedDocId: allowedDoc.id,
      });
    }
  }

  const addHistoricalName = (rawName: unknown) => {
    if (typeof rawName !== "string") return;
    const clean = rawName.trim();
    const normName = normalizeText(clean);
    if (!normName || normName === "coordenador geral" || normName === "professor") return;
    if (linkedGoogleNames.has(normName) || byNormName.has(normName)) return;

    byNormName.set(normName, {
      id: `history:${encodeURIComponent(normName)}`,
      name: clean,
      role: "professor",
    });
  };

  for (const schedDoc of schedulesSnap.docs) {
    addHistoricalName(schedDoc.data().professorName);
  }
  for (const quotaDoc of customQuotasSnap.docs) {
    addHistoricalName(quotaDoc.data().professorName);
  }

  return Array.from(byNormName.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR")
  );
}

async function migrateLegacySchedules(
  adminDb: FirebaseFirestore.Firestore,
  legacyUid: string,
  newUid: string,
  officialName: string
): Promise<number> {
  const snap = await adminDb
    .collection("schedules")
    .where("professorId", "==", legacyUid)
    .get();

  if (snap.empty) return 0;

  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = adminDb.batch();
    for (const docSnap of snap.docs.slice(i, i + 400)) {
      batch.update(docSnap.ref, {
        professorId: newUid,
        professorName: officialName,
      });
    }
    await batch.commit();
  }

  return snap.docs.length;
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      return NextResponse.json(
        { error: "Token de autenticação não enviado." },
        { status: 401 }
      );
    }

    let body: GoogleSessionBody = {};
    try {
      body = (await request.json()) as GoogleSessionBody;
    } catch {
      body = {};
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminFirestore();

    const decoded = await adminAuth.verifyIdToken(token);
    const uid = decoded.uid;
    const emailLower = normalizeEmail(decoded.email);

    if (!emailLower || decoded.email_verified === false) {
      return NextResponse.json(
        {
          code: "unverified_email",
          error: "Sua conta Google precisa estar com o e-mail verificado para acessar o sistema.",
        },
        { status: 403 }
      );
    }

    const [userDocSnap, exceptionDocSnap] = await Promise.all([
      adminDb.doc(`users/${uid}`).get(),
      adminDb.doc(`allowed_emails/${emailLower}`).get(),
    ]);

    const exceptionData = exceptionDocSnap.exists ? exceptionDocSnap.data() : undefined;
    const access = evaluateGoogleAccess({
      email: emailLower,
      exceptionRole: exceptionData?.role,
    });

    // Bloqueia contas fora de @enova.educacao.ba.gov.br sem exceção/ADM
    if (!access.allowed || !access.role) {
      if (!userDocSnap.exists) {
        await adminAuth.deleteUser(uid).catch(() => {});
      }
      return NextResponse.json(
        {
          code: "unauthorized_email",
          error:
            "Acesso restrito a e-mails institucionais (@enova.educacao.ba.gov.br) ou contas previamente liberadas pela Coordenação.",
        },
        { status: 403 }
      );
    }

    // Caso 1: Usuário Google já possui cadastro em `users/{uid}`
    if (userDocSnap.exists) {
      const existingData = userDocSnap.data() ?? {};
      if (existingData.blocked === true) {
        return NextResponse.json(
          {
            code: "blocked_user",
            error: "Seu acesso foi bloqueado pela Coordenação.",
          },
          { status: 403 }
        );
      }

      const currentRole = roleFromUnknown(existingData.role);
      const effectiveRole =
        access.reason === "admin_env" ? "admin" : currentRole;
      const officialName =
        typeof existingData.name === "string" && existingData.name.trim()
          ? existingData.name.trim()
          : formatProperSchoolName(decoded.name || emailLower.split("@")[0] || "Usuário");

      if (!isStagingReadOnlyEnv()) {
        await userDocSnap.ref.set(
          {
            name: officialName,
            role: effectiveRole,
            email: emailLower,
            photoURL: typeof decoded.picture === "string" ? decoded.picture : null,
            authProvider: "google",
            mustChangePassword: false,
            lastLoginAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      return NextResponse.json({
        status: "ok",
        user: {
          uid,
          name: officialName,
          role: effectiveRole,
          email: emailLower,
          photoURL: typeof decoded.picture === "string" ? decoded.picture : null,
        },
      });
    }

    if (isStagingReadOnlyEnv()) {
      return NextResponse.json(
        {
          code: "staging_read_only",
          error: STAGING_READ_ONLY_MESSAGE,
        },
        { status: 403 }
      );
    }

    // Garante que a lista do SIGEduc esteja razoavelmente atualizada antes do vínculo (sem travar login)
    await Promise.race([
      runSigeducSyncIfNeeded({ force: false }).catch(() => null),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);

    const candidates = await buildUnlinkedRosterCandidates(adminDb, uid);
    const displayName = typeof decoded.name === "string" ? decoded.name.trim() : "";

    let chosenCandidate: RosterCandidate | null = null;
    let finalName = displayName
      ? formatProperSchoolName(displayName)
      : formatProperSchoolName(emailLower.split("@")[0] || "Professor");
    let finalRole: AppRole = access.role;

    if (exceptionData && typeof exceptionData.name === "string" && exceptionData.name.trim()) {
      finalName = exceptionData.name.trim();
      const normExceptionName = normalizeText(finalName);
      chosenCandidate =
        candidates.find((c) => normalizeText(c.name) === normExceptionName) ?? null;
      finalRole = pickHighestRole(access.role, chosenCandidate?.role);
    } else if (body.confirmCandidateId) {
      const selected = candidates.find((c) => c.id === body.confirmCandidateId);
      if (!selected) {
        return NextResponse.json(
          { error: "O vínculo selecionado não está mais disponível. Tente novamente." },
          { status: 400 }
        );
      }
      chosenCandidate = selected;
      finalName = selected.name;
      finalRole = pickHighestRole(access.role, selected.role);
    } else if (body.useDefaultName === true) {
      chosenCandidate = null;
      finalRole = pickHighestRole(access.role);
    } else {
      const matchResult = matchGoogleUserToRoster({
        displayName,
        email: emailLower,
        candidates,
      });
      finalName = matchResult.defaultName;

      if (matchResult.outcome === "needs_confirmation") {
        return NextResponse.json({
          status: "needs_confirmation",
          email: emailLower,
          displayName,
          defaultName: matchResult.defaultName,
          suggestedCandidates: matchResult.suggestedCandidates,
          allCandidates: candidates.slice(0, 200),
        });
      }

      if (matchResult.outcome === "matched" && matchResult.matchedCandidate) {
        chosenCandidate = matchResult.matchedCandidate;
        finalName = chosenCandidate.name;
        finalRole = pickHighestRole(access.role, chosenCandidate.role);
      }
    }

    let migratedSchedulesCount = 0;

    if (chosenCandidate?.legacyUid && chosenCandidate.legacyUid !== uid) {
      migratedSchedulesCount = await migrateLegacySchedules(
        adminDb,
        chosenCandidate.legacyUid,
        uid,
        finalName
      );
      await adminDb.doc(`users/${chosenCandidate.legacyUid}`).delete().catch(() => {});

      try {
        const legacyAuthUser = await adminAuth.getUser(chosenCandidate.legacyUid);
        if (legacyAuthUser.email?.toLowerCase().endsWith("@labschool.app")) {
          await adminAuth.deleteUser(chosenCandidate.legacyUid);
        }
      } catch {
        // Ignora caso o UID legado já não exista no Firebase Auth
      }
    }

    if (chosenCandidate?.allowedDocId) {
      await adminDb.doc(`allowed_users/${chosenCandidate.allowedDocId}`).delete().catch(() => {});
    }

    await adminDb.doc(`users/${uid}`).set({
      name: finalName,
      role: finalRole,
      email: emailLower,
      photoURL: typeof decoded.picture === "string" ? decoded.picture : null,
      authProvider: "google",
      mustChangePassword: false,
      createdAt: FieldValue.serverTimestamp(),
      lastLoginAt: FieldValue.serverTimestamp(),
      ...(chosenCandidate?.username ? { username: chosenCandidate.username } : {}),
      ...(chosenCandidate?.legacyUid ? { migratedFromUid: chosenCandidate.legacyUid } : {}),
    });

    await adminDb.collection("logs").add({
      professorId: uid,
      professorName: finalName,
      action: chosenCandidate?.legacyUid ? "user_google_migrated" : "user_google_login",
      performedBy: { uid, name: finalName, role: finalRole },
      details: chosenCandidate?.legacyUid
        ? `vinculou a conta Google (${emailLower}) e migrou ${migratedSchedulesCount} agendamento(s) anteriores`
        : `ativou acesso institucional via Google (${emailLower})`,
      timestamp: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      status: "ok",
      user: {
        uid,
        name: finalName,
        role: finalRole,
        email: emailLower,
        photoURL: typeof decoded.picture === "string" ? decoded.picture : null,
      },
    });
  } catch (error: unknown) {
    if (error instanceof AdminConfigError) {
      return NextResponse.json(
        {
          code: "admin_not_configured",
          error:
            "Configuração do Firebase Admin ausente no servidor. Verifique as variáveis de ambiente.",
        },
        { status: 500 }
      );
    }

    console.error("[google-session] Erro na autenticação Google:", error);
    return NextResponse.json(
      { error: "Não foi possível validar sua conta Google no momento." },
      { status: 500 }
    );
  }
}
