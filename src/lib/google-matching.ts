/**
 * Regras puras de correspondência inteligente entre contas Google (@enova)
 * e o cadastro escolar (contas legadas, lista sincronizada do SIGEduc e histórico).
 * Sem dependências externas para execução direta via Node.js.
 */

export type MatchingRole = "professor" | "secretario" | "admin";

export interface RosterCandidate {
  id: string;
  name: string;
  role: MatchingRole;
  username?: string;
  legacyUid?: string;
  allowedDocId?: string;
}

export interface ScoredCandidate {
  candidate: RosterCandidate;
  score: number;
  reason: "exact_name" | "exact_username" | "subset_name" | "email_tokens" | "first_last";
}

export interface RosterMatchResult {
  outcome: "matched" | "needs_confirmation" | "new_google_user";
  matchedCandidate: RosterCandidate | null;
  suggestedCandidates: RosterCandidate[];
  defaultName: string;
}

const NAME_CONNECTORS = new Set(["de", "da", "do", "dos", "das", "e"]);

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatProperSchoolName(rawName: string): string {
  return rawName
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word, index) => {
      if (index > 0 && NAME_CONNECTORS.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function deriveFallbackNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "usuario";
  const cleaned = local
    .replace(/\d+$/g, "")
    .replace(/[._-]+/g, " ")
    .trim();
  return formatProperSchoolName(cleaned || local);
}

function getSignificantTokens(name: string): string[] {
  return normalizeText(name)
    .split(" ")
    .filter((token) => token.length > 1 && !NAME_CONNECTORS.has(token));
}

function getEmailLocalTokens(email: string): { rawLocal: string; alphaLocal: string; tokens: string[] } {
  const rawLocal = (email.split("@")[0] ?? "").trim().toLowerCase();
  const normalizedLocal = rawLocal
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9._-]/g, "");
  const alphaLocal = normalizedLocal.replace(/\d+$/g, "");
  const tokens = alphaLocal
    .split(/[._-]+/)
    .map((t) => t.replace(/\d+/g, "").trim())
    .filter((t) => t.length > 1 && !NAME_CONNECTORS.has(t));

  return { rawLocal: normalizedLocal, alphaLocal, tokens };
}

function tokensAreSubset(needle: string[], haystack: string[]): boolean {
  if (needle.length === 0) return false;
  const haySet = new Set(haystack);
  return needle.every((token) => haySet.has(token));
}

export function matchGoogleUserToRoster(params: {
  displayName?: string | null;
  email: string;
  candidates: RosterCandidate[];
}): RosterMatchResult {
  const cleanDisplay = (params.displayName ?? "").trim();
  const defaultName = cleanDisplay
    ? formatProperSchoolName(cleanDisplay)
    : deriveFallbackNameFromEmail(params.email);

  const normDisplay = normalizeText(cleanDisplay);
  const displayTokens = getSignificantTokens(cleanDisplay);
  const emailInfo = getEmailLocalTokens(params.email);

  const scored: ScoredCandidate[] = [];

  for (const candidate of params.candidates) {
    const normCand = normalizeText(candidate.name);
    if (!normCand) continue;
    const candTokens = getSignificantTokens(candidate.name);
    const candUsername = (candidate.username ?? "").trim().toLowerCase();

    if (normDisplay && normCand === normDisplay) {
      scored.push({ candidate, score: 100, reason: "exact_name" });
      continue;
    }

    if (
      candUsername &&
      (emailInfo.rawLocal === candUsername || emailInfo.alphaLocal === candUsername)
    ) {
      scored.push({ candidate, score: 95, reason: "exact_username" });
      continue;
    }

    if (
      displayTokens.length >= 2 &&
      (tokensAreSubset(displayTokens, candTokens) || tokensAreSubset(candTokens, displayTokens))
    ) {
      scored.push({ candidate, score: 75, reason: "subset_name" });
      continue;
    }

    if (emailInfo.tokens.length >= 2 && tokensAreSubset(emailInfo.tokens, candTokens)) {
      scored.push({ candidate, score: 70, reason: "email_tokens" });
      continue;
    }

    if (displayTokens.length >= 2 && candTokens.length >= 2) {
      const sameFirst = displayTokens[0] === candTokens[0];
      const sameLast = displayTokens[displayTokens.length - 1] === candTokens[candTokens.length - 1];
      if (sameFirst && sameLast) {
        scored.push({ candidate, score: 60, reason: "first_last" });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score || a.candidate.name.localeCompare(b.candidate.name, "pt-BR"));

  if (scored.length === 0) {
    return {
      outcome: "new_google_user",
      matchedCandidate: null,
      suggestedCandidates: [],
      defaultName,
    };
  }

  const top = scored[0]!;
  const second = scored[1];

  // Auto-vínculo sem atrito quando há correspondência exata e única
  if (top.score >= 95 && (!second || second.score < 95)) {
    return {
      outcome: "matched",
      matchedCandidate: top.candidate,
      suggestedCandidates: [top.candidate],
      defaultName: top.candidate.name,
    };
  }

  return {
    outcome: "needs_confirmation",
    matchedCandidate: null,
    suggestedCandidates: scored.slice(0, 6).map((item) => item.candidate),
    defaultName,
  };
}
