/**
 * Cliente HTTP server-only para consultar o Relatório de Formação de Servidores
 * no Portal da Transparência do SIGEduc BA (CETEP Recôncavo II Alberto Torres).
 */

import {
  parseSigeducReportHtml,
  parseSigeducSchoolSelectStep,
  parseSigeducSearchStep,
  type SigeducParseResult,
} from "./sigeduc-parser";

const SIGEDUC_BASE_URL = "https://sigeduc.educacao.ba.gov.br";
const SIGEDUC_REPORT_PATH =
  "/sigeduc/public/transparencia/pages/consulta/relatorio_formacaoServidores/consulta_formacao_servidores.jsf";

const NTE_21_CODE = "5914";
const SCHOOL_SEARCH_NAME = "Alberto Torres";
const SCHOOL_ADDRESS_FRAGMENT = "RUA RUI BARBOSA";
const REQUEST_TIMEOUT_MS = 12_000;

function mergeCookies(cookieJar: Map<string, string>, headers: Headers): void {
  const rawSetCookies =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : headers.get("set-cookie")
        ? [headers.get("set-cookie") as string]
        : [];

  for (const headerLine of rawSetCookies) {
    const firstPart = headerLine.split(";")[0]?.trim();
    if (!firstPart) continue;
    const eqIndex = firstPart.indexOf("=");
    if (eqIndex <= 0) continue;
    const name = firstPart.slice(0, eqIndex).trim();
    const value = firstPart.slice(eqIndex + 1).trim();
    if (name) {
      cookieJar.set(name, value);
    }
  }
}

function formatCookieHeader(cookieJar: Map<string, string>): string {
  return Array.from(cookieJar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

function resolveSigeducUrl(actionOrPath: string): string {
  if (actionOrPath.startsWith("http://") || actionOrPath.startsWith("https://")) {
    return actionOrPath;
  }
  const normalized = actionOrPath.startsWith("/") ? actionOrPath : `/${actionOrPath}`;
  return `${SIGEDUC_BASE_URL}${normalized}`;
}

/**
 * Executa a consulta pública em 3 passos no SIGEduc BA e retorna a lista
 * consolidada de professores e membros de coordenação/direção da escola.
 */
export async function fetchSigeducAlbertoTorresStaff(): Promise<SigeducParseResult> {
  const cookieJar = new Map<string, string>();
  const commonHeaders = {
    "User-Agent": "AgendaLab-Sync/1.0 (+https://github.com/devmagary/agendador-labs)",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  };

  // Passo 1: GET inicial para capturar JSESSIONID, ViewState e DOUBLE_CHECK_TOKEN
  const res1 = await fetch(`${SIGEDUC_BASE_URL}${SIGEDUC_REPORT_PATH}`, {
    method: "GET",
    headers: commonHeaders,
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res1.ok) {
    throw new Error(`SIGEduc respondeu HTTP ${res1.status} na etapa inicial.`);
  }
  mergeCookies(cookieJar, res1.headers);
  const html1 = await res1.text();

  const step1 = parseSigeducSearchStep(html1);
  if (!step1) {
    throw new Error("Não foi possível interpretar o formulário inicial do SIGEduc.");
  }

  // Passo 2: POST da pesquisa filtrando NTE 21, Cruz das Almas e Alberto Torres
  const searchParams = new URLSearchParams({
    "demo-form2": "demo-form2",
    DOUBLE_CHECK_TOKEN: step1.doubleCheckToken,
    "demo-form2:checkDired": "on",
    "demo-form2:j_id_jsp_13167961_4": NTE_21_CODE,
    "demo-form2:checkMunicipio": "on",
    "demo-form2:comboMunicipios": step1.cruzDasAlmasCode,
    "demo-form2:checkEscola": "on",
    "demo-form2:j_id_jsp_13167961_14": SCHOOL_SEARCH_NAME,
    "demo-form2:j_id_jsp_13167961_15": "Buscar",
    "javax.faces.ViewState": step1.viewState,
  });

  const res2 = await fetch(resolveSigeducUrl(step1.action), {
    method: "POST",
    headers: {
      ...commonHeaders,
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: formatCookieHeader(cookieJar),
    },
    body: searchParams.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res2.ok) {
    throw new Error(`SIGEduc respondeu HTTP ${res2.status} na busca da escola.`);
  }
  mergeCookies(cookieJar, res2.headers);
  const html2 = await res2.text();

  const step2 = parseSigeducSchoolSelectStep(html2, SCHOOL_ADDRESS_FRAGMENT);
  if (!step2) {
    throw new Error("Escola Alberto Torres (Rua Rui Barbosa) não localizada na resposta do SIGEduc.");
  }

  // Passo 3: POST selecionando o idEscola para abrir o relatório completo
  const reportParams = new URLSearchParams({
    [step2.formId]: step2.formId,
    [step2.paramKey]: step2.paramVal,
    idEscola: step2.idEscola,
    "javax.faces.ViewState": step2.viewState,
  });
  if (step2.doubleCheckToken) {
    reportParams.set("DOUBLE_CHECK_TOKEN", step2.doubleCheckToken);
  }

  const res3 = await fetch(resolveSigeducUrl(step2.action), {
    method: "POST",
    headers: {
      ...commonHeaders,
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: formatCookieHeader(cookieJar),
    },
    body: reportParams.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res3.ok) {
    throw new Error(`SIGEduc respondeu HTTP ${res3.status} ao carregar o relatório de servidores.`);
  }
  const html3 = await res3.text();

  const parsed = parseSigeducReportHtml(html3);
  if (parsed.staff.length === 0) {
    throw new Error("O relatório do SIGEduc retornou vazio ou com layout alterado.");
  }

  return parsed;
}
