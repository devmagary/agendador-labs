import assert from "node:assert/strict";
import {
  DEFAULT_ALLOWED_EMAIL_DOMAINS,
  evaluateGoogleAccess,
  isAdminEmail,
  isInstitutionalEmail,
  normalizeEmail,
  parseAllowedDomains,
  parseCsvEmailList,
  pickHighestRole,
} from "../src/lib/google-access-policy.ts";
import {
  deriveFallbackNameFromEmail,
  formatProperSchoolName,
  matchGoogleUserToRoster,
} from "../src/lib/google-matching.ts";

console.log("=====================================================");
console.log("AGENDA LAB GOOGLE OAUTH & ROSTER MATCHING TEST HARNESS");
console.log("=====================================================\n");

let passedCount = 0;
let totalCount = 0;

function runTest(name, fn) {
  totalCount++;
  try {
    fn();
    console.log(`[PASS] Test ${totalCount}: ${name}`);
    passedCount++;
  } catch (err) {
    console.error(`[FAIL] Test ${totalCount}: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

runTest("normalizeEmail and domain/env parsers work consistently", () => {
  assert.deepEqual(DEFAULT_ALLOWED_EMAIL_DOMAINS, ["enova.educacao.ba.gov.br"]);
  assert.equal(normalizeEmail("  Prof.Maria@ENOVA.EDUCACAO.BA.GOV.BR "), "prof.maria@enova.educacao.ba.gov.br");
  assert.deepEqual(
    parseCsvEmailList("adm@gmail.com, dev.magary@gmail.com; invalido"),
    ["adm@gmail.com", "dev.magary@gmail.com"]
  );
  assert.deepEqual(parseAllowedDomains(undefined), ["enova.educacao.ba.gov.br"]);
  assert.deepEqual(parseAllowedDomains("@enova.educacao.ba.gov.br, escola.ba.gov.br"), [
    "enova.educacao.ba.gov.br",
    "escola.ba.gov.br",
  ]);
});

runTest("institutional domain allows @enova.educacao.ba.gov.br and blocks external domains", () => {
  assert.equal(isInstitutionalEmail("maria.silva@enova.educacao.ba.gov.br", undefined), true);
  assert.equal(isInstitutionalEmail("MARIA.SILVA@ENOVA.EDUCACAO.BA.GOV.BR", undefined), true);
  assert.equal(isInstitutionalEmail("fake@enova.educacao.ba.gov.br.evil.com", undefined), false);
  assert.equal(isInstitutionalEmail("prof@gmail.com", undefined), false);
});

runTest("evaluateGoogleAccess prioritizes ADMIN_EMAILS, then exception allowlist, then institutional domain", () => {
  const adminEmails = "dev.magary@gmail.com, coord@enova.educacao.ba.gov.br";

  assert.deepEqual(
    evaluateGoogleAccess({
      email: "DEV.MAGARY@gmail.com",
      adminEmailsRaw: adminEmails,
    }),
    {
      allowed: true,
      email: "dev.magary@gmail.com",
      reason: "admin_env",
      role: "admin",
    }
  );

  assert.deepEqual(
    evaluateGoogleAccess({
      email: "secretaria.escola@gmail.com",
      exceptionRole: "secretario",
      adminEmailsRaw: adminEmails,
    }),
    {
      allowed: true,
      email: "secretaria.escola@gmail.com",
      reason: "exception_allowlist",
      role: "secretario",
    }
  );

  assert.deepEqual(
    evaluateGoogleAccess({
      email: "joao.souza@enova.educacao.ba.gov.br",
      adminEmailsRaw: adminEmails,
    }),
    {
      allowed: true,
      email: "joao.souza@enova.educacao.ba.gov.br",
      reason: "institutional_domain",
      role: "professor",
    }
  );

  assert.deepEqual(
    evaluateGoogleAccess({
      email: "intruso@gmail.com",
      adminEmailsRaw: adminEmails,
    }),
    {
      allowed: false,
      email: "intruso@gmail.com",
      reason: "unauthorized_domain",
      role: null,
    }
  );

  assert.equal(isAdminEmail("coord@enova.educacao.ba.gov.br", adminEmails), true);
  assert.equal(isAdminEmail("outro@enova.educacao.ba.gov.br", adminEmails), false);
});

runTest("pickHighestRole respects admin > secretario > professor", () => {
  assert.equal(pickHighestRole("professor", "admin"), "admin");
  assert.equal(pickHighestRole("professor", "secretario"), "secretario");
  assert.equal(pickHighestRole(null, undefined, "professor"), "professor");
});

runTest("matchGoogleUserToRoster auto-matches exact names and institutional usernames", () => {
  const candidates = [
    {
      id: "legacy:u1",
      name: "Thauan Silva",
      role: "admin",
      username: "thauan.silva",
      legacyUid: "u1",
    },
    {
      id: "allowed:maria.souza",
      name: "Maria Aparecida da Silva",
      role: "professor",
      username: "maria.aparecida",
      allowedDocId: "maria.aparecida",
    },
  ];

  // Match exato por nome (sem diferença por acento/caixa)
  const exactName = matchGoogleUserToRoster({
    displayName: "THAUAN SILVA",
    email: "thauan@enova.educacao.ba.gov.br",
    candidates,
  });
  assert.equal(exactName.outcome, "matched");
  assert.equal(exactName.matchedCandidate?.id, "legacy:u1");

  // Match exato por prefixo do e-mail @enova (ignorando sufixo numérico da rede estadual)
  const exactUsername = matchGoogleUserToRoster({
    displayName: "Thauan S.",
    email: "thauan.silva12@enova.educacao.ba.gov.br",
    candidates,
  });
  assert.equal(exactUsername.outcome, "matched");
  assert.equal(exactUsername.matchedCandidate?.id, "legacy:u1");
});

runTest("matchGoogleUserToRoster asks confirmation on ambiguous/partial matches and auto-creates unseen @enova users", () => {
  const candidates = [
    {
      id: "allowed:maria.aparecida",
      name: "Maria Aparecida da Silva",
      role: "professor",
      username: "maria.aparecida",
      allowedDocId: "maria.aparecida",
    },
    {
      id: "allowed:maria.jose",
      name: "Maria José Silva",
      role: "admin",
      username: "maria.jose",
      allowedDocId: "maria.jose",
    },
  ];

  const ambiguous = matchGoogleUserToRoster({
    displayName: "Maria Silva",
    email: "maria.silva@enova.educacao.ba.gov.br",
    candidates,
  });
  assert.equal(ambiguous.outcome, "needs_confirmation");
  assert.equal(ambiguous.suggestedCandidates.length, 2);

  const brandNew = matchGoogleUserToRoster({
    displayName: "CARLOS EDUARDO NOGUEIRA",
    email: "carlos.nogueira@enova.educacao.ba.gov.br",
    candidates,
  });
  assert.equal(brandNew.outcome, "new_google_user");
  assert.equal(brandNew.matchedCandidate, null);
  assert.equal(brandNew.defaultName, "Carlos Eduardo Nogueira");
});

runTest("formatProperSchoolName and deriveFallbackNameFromEmail format Portuguese names properly", () => {
  assert.equal(formatProperSchoolName("ANA PAULA DOS SANTOS DE JESUS"), "Ana Paula dos Santos de Jesus");
  assert.equal(deriveFallbackNameFromEmail("pedro.henrique14@enova.educacao.ba.gov.br"), "Pedro Henrique");
});

console.log(`\n=====================================================`);
console.log(`ALL ${passedCount}/${totalCount} GOOGLE AUTH TESTS PASSED.`);
console.log(`=====================================================`);
