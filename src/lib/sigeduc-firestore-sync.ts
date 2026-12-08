/**
 * Orquestrador server-only de sincronização entre SIGEduc BA e Firestore,
 * mantendo o cadastro escolar (`allowed_users`) atualizado para vínculo com Google OAuth
 * e seleção pela Secretaria no agendamento.
 */

import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { getAdminAuth, getAdminFirestore } from "./firebase-admin";
import { fetchSigeducAlbertoTorresStaff } from "./sigeduc-sync";
import { generateUsernameFromName, normalizeForComparison } from "./username-utils";

export const SIGEDUC_SYNC_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

export interface SigeducCreatedUserSummary {
  username: string;
  name: string;
  role: "professor" | "admin";
  sourceRoleLabel: string;
}

export interface SigeducSyncResult {
  performedSync: boolean;
  createdUsers: SigeducCreatedUserSummary[];
  alreadyRegisteredCount: number;
  totalFromSigeduc: number;
  ignoredAdminRows: number;
  lastSyncAt: string | null;
  stale: boolean;
  error?: string;
}

let syncInFlight: Promise<SigeducSyncResult> | null = null;

function loginFromLegacyEmail(email: string | undefined | null): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  const suffix = "@labschool.app";
  if (!trimmed.endsWith(suffix)) return null;
  const login = trimmed.slice(0, -suffix.length);
  return login.length > 0 ? login : null;
}

function toIsoStringOrNull(ts: unknown): string | null {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (typeof ts === "object" && ts !== null && "toDate" in ts) {
    try {
      return (ts as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Garante que documentos legados em `users` possuam o campo `username` salvo,
 * ignorando contas já migradas para Google OAuth.
 */
async function resolveAndBackfillUsernames(
  adminAuth: Auth,
  adminDb: Firestore,
  usersDocs: FirebaseFirestore.QueryDocumentSnapshot[]
): Promise<Map<string, string>> {
  const uidToUsername = new Map<string, string>();
  const missingUids: string[] = [];

  for (const docSnap of usersDocs) {
    const data = docSnap.data();
    const storedUsername =
      typeof data.username === "string" ? data.username.trim().toLowerCase() : "";
    if (storedUsername) {
      uidToUsername.set(docSnap.id, storedUsername);
    } else if (data.authProvider !== "google") {
      missingUids.push(docSnap.id);
    }
  }

  if (missingUids.length === 0) {
    return uidToUsername;
  }

  const missingSet = new Set(missingUids);
  const authEmailLogins = new Map<string, string>();
  let nextPageToken: string | undefined;

  do {
    const page = await adminAuth.listUsers(1000, nextPageToken);
    for (const authUser of page.users) {
      if (missingSet.has(authUser.uid)) {
        const login = loginFromLegacyEmail(authUser.email);
        if (login) {
          authEmailLogins.set(authUser.uid, login);
          uidToUsername.set(authUser.uid, login);
        }
      }
    }
    nextPageToken = page.pageToken;
  } while (nextPageToken);

  if (authEmailLogins.size > 0) {
    const entries = Array.from(authEmailLogins.entries());
    for (let i = 0; i < entries.length; i += 400) {
      const batch = adminDb.batch();
      for (const [uid, login] of entries.slice(i, i + 400)) {
        batch.update(adminDb.doc(`users/${uid}`), { username: login });
      }
      await batch.commit();
    }
  }

  return uidToUsername;
}

async function executeSigeducSync(options: {
  force: boolean;
  triggeredBy?: { uid: string; name: string; role: string };
}): Promise<SigeducSyncResult> {
  const adminAuth = getAdminAuth();
  const adminDb = getAdminFirestore();

  const syncDocRef = adminDb.doc("settings/sigeduc_sync");
  const syncSnap = await syncDocRef.get();
  const syncData = syncSnap.exists ? syncSnap.data() : undefined;
  const lastSyncIso = toIsoStringOrNull(syncData?.lastSyncAt);
  const lastSyncMs = lastSyncIso ? Date.parse(lastSyncIso) : 0;

  if (
    !options.force &&
    lastSyncMs > 0 &&
    Date.now() - lastSyncMs < SIGEDUC_SYNC_TTL_MS &&
    syncData?.lastSyncStatus === "ok"
  ) {
    return {
      performedSync: false,
      createdUsers: [],
      alreadyRegisteredCount: Number(syncData?.totalFromSigeduc) || 0,
      totalFromSigeduc: Number(syncData?.totalFromSigeduc) || 0,
      ignoredAdminRows: Number(syncData?.ignoredAdminRows) || 0,
      lastSyncAt: lastSyncIso,
      stale: false,
    };
  }

  try {
    const [sigeducResult, usersSnap, allowedSnap] = await Promise.all([
      fetchSigeducAlbertoTorresStaff(),
      adminDb.collection("users").get(),
      adminDb.collection("allowed_users").get(),
    ]);

    const uidToUsername = await resolveAndBackfillUsernames(
      adminAuth,
      adminDb,
      usersSnap.docs
    );

    const existingNormalizedNames = new Set<string>();
    const existingUsernames = new Set<string>(["admin"]);

    for (const userDoc of usersSnap.docs) {
      const data = userDoc.data();
      if (typeof data.name === "string" && data.name.trim()) {
        existingNormalizedNames.add(normalizeForComparison(data.name));
      }
      const login = uidToUsername.get(userDoc.id);
      if (login) {
        existingUsernames.add(login);
      }
    }

    for (const allowedDoc of allowedSnap.docs) {
      const data = allowedDoc.data();
      existingUsernames.add(allowedDoc.id.trim().toLowerCase());
      if (typeof data.name === "string" && data.name.trim()) {
        existingNormalizedNames.add(normalizeForComparison(data.name));
      }
    }

    const createdUsers: SigeducCreatedUserSummary[] = [];
    let alreadyRegisteredCount = 0;

    for (const member of sigeducResult.staff) {
      if (existingNormalizedNames.has(member.normalizedName)) {
        alreadyRegisteredCount++;
        continue;
      }

      const username = generateUsernameFromName(member.name, existingUsernames);
      existingNormalizedNames.add(member.normalizedName);
      createdUsers.push({
        username,
        name: member.name,
        role: member.role,
        sourceRoleLabel: member.sourceRoleLabel,
      });
    }

    if (createdUsers.length > 0) {
      for (let i = 0; i < createdUsers.length; i += 400) {
        const batch = adminDb.batch();
        for (const item of createdUsers.slice(i, i + 400)) {
          batch.set(adminDb.doc(`allowed_users/${item.username}`), {
            name: item.name,
            role: item.role,
            source: "sigeduc",
            sigeducRoleLabel: item.sourceRoleLabel,
            createdAt: FieldValue.serverTimestamp(),
          });
        }
        await batch.commit();
      }

      const isManual = Boolean(options.triggeredBy);
      const actor = options.triggeredBy ?? {
        uid: "system-sigeduc",
        name: "Sincronização SIGEduc",
        role: "system",
      };

      await adminDb.collection("logs").add({
        professorId: actor.uid,
        professorName: actor.name,
        action: isManual ? "sigeduc_manual_sync" : "sigeduc_auto_sync",
        performedBy: actor,
        details: `sincronizou o relatório do SIGEduc (Alberto Torres) e pré-cadastrou ${createdUsers.length} ${createdUsers.length === 1 ? "novo usuário" : "novos usuários"}`,
        createdCount: createdUsers.length,
        totalFromSigeduc: sigeducResult.staff.length,
        timestamp: FieldValue.serverTimestamp(),
      });
    }

    await syncDocRef.set(
      {
        lastSyncAt: FieldValue.serverTimestamp(),
        lastSyncStatus: "ok",
        totalFromSigeduc: sigeducResult.staff.length,
        createdCount: createdUsers.length,
        ignoredAdminRows: sigeducResult.ignoredAdminRows,
        lastError: FieldValue.delete(),
      },
      { merge: true }
    );

    return {
      performedSync: true,
      createdUsers,
      alreadyRegisteredCount,
      totalFromSigeduc: sigeducResult.staff.length,
      ignoredAdminRows: sigeducResult.ignoredAdminRows,
      lastSyncAt: new Date().toISOString(),
      stale: false,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro ao consultar o portal do SIGEduc.";
    console.error("[sigeduc-sync] Falha na sincronização:", message);

    await syncDocRef
      .set(
        {
          lastSyncStatus: "error",
          lastError: message,
          lastAttemptAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .catch(() => {});

    if (options.force) {
      throw error;
    }

    return {
      performedSync: false,
      createdUsers: [],
      alreadyRegisteredCount: 0,
      totalFromSigeduc: Number(syncData?.totalFromSigeduc) || 0,
      ignoredAdminRows: Number(syncData?.ignoredAdminRows) || 0,
      lastSyncAt: lastSyncIso,
      stale: true,
      error: message,
    };
  }
}

export async function runSigeducSyncIfNeeded(options?: {
  force?: boolean;
  triggeredBy?: { uid: string; name: string; role: string };
}): Promise<SigeducSyncResult> {
  const force = Boolean(options?.force);

  if (!force && syncInFlight) {
    return syncInFlight;
  }

  const run = executeSigeducSync({
    force,
    triggeredBy: options?.triggeredBy,
  });

  if (!force) {
    syncInFlight = run.finally(() => {
      syncInFlight = null;
    });
    return syncInFlight;
  }

  return run;
}
