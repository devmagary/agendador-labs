/**
 * Parser puro do relatório público de Formação de Servidores do SIGEduc BA.
 * Sem dependências de rede ou Firebase para permitir testes unitários diretos.
 */

export type SigeducAssignedRole = "professor" | "admin";

export interface SigeducStaffMember {
  name: string;
  normalizedName: string;
  role: SigeducAssignedRole;
  sourceRoleLabel: string;
}

export interface SigeducParseResult {
  staff: SigeducStaffMember[];
  academicUniqueCount: number;
  adminMatchedCount: number;
  ignoredAdminRows: number;
}

export interface SigeducSearchStepTokens {
  action: string;
  doubleCheckToken: string;
  viewState: string;
  cruzDasAlmasCode: string;
}

export interface SigeducSchoolLinkTokens {
  action: string;
  formId: string;
  paramKey: string;
  paramVal: string;
  idEscola: string;
  doubleCheckToken: string;
  viewState: string;
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  Agrave: "À",
  Aacute: "Á",
  Acirc: "Â",
  Atilde: "Ã",
  Auml: "Ä",
  agrave: "à",
  aacute: "á",
  acirc: "â",
  atilde: "ã",
  auml: "ä",
  Ccedil: "Ç",
  ccedil: "ç",
  Egrave: "È",
  Eacute: "É",
  Ecirc: "Ê",
  Euml: "Ë",
  egrave: "è",
  eacute: "é",
  ecirc: "ê",
  euml: "ë",
  Igrave: "Ì",
  Iacute: "Í",
  Icirc: "Î",
  Iuml: "Ï",
  igrave: "ì",
  iacute: "í",
  icirc: "î",
  iuml: "ï",
  Ntilde: "Ñ",
  ntilde: "ñ",
  Ograve: "Ò",
  Oacute: "Ó",
  Ocirc: "Ô",
  Otilde: "Õ",
  Ouml: "Ö",
  ograve: "ò",
  oacute: "ó",
  ocirc: "ô",
  otilde: "õ",
  ouml: "ö",
  Ugrave: "Ù",
  Uacute: "Ú",
  Ucirc: "Û",
  Uuml: "Ü",
  ugrave: "ù",
  uacute: "ú",
  ucirc: "û",
  uuml: "ü",
  ordm: "º",
  ordf: "ª",
};

const LOWERCASE_PREPOSITIONS = new Set(["de", "da", "do", "dos", "das", "e"]);

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function formatName(rawName: string): string {
  return rawName
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .map((w) => (LOWERCASE_PREPOSITIONS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_ENTITIES[name] ?? full);
}

function stripTagsAndClean(htmlCell: string): string {
  return decodeHtmlEntities(htmlCell.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Classifica a função da tabela Vagas Administrativas do SIGEduc.
 * Apenas Diretor(a), Vice-Diretor(a) e Coordenador(a) recebem papel `admin`.
 */
export function classifyAdminFunction(funcao: string): "admin" | null {
  const norm = normalizeText(funcao);
  if (!norm) return null;
  if (norm.includes("diretor") || norm.includes("coordenador")) {
    return "admin";
  }
  return null;
}

export function parseSigeducSearchStep(html: string): SigeducSearchStepTokens | null {
  const action = html.match(/<form id="demo-form2"[^>]*action="([^"]+)"/)?.[1];
  const doubleCheckToken = html.match(/name="DOUBLE_CHECK_TOKEN"\s+value="([^"]+)"/)?.[1];
  const viewState =
    html.match(/name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/)?.[1] ?? "j_id1";
  const cruzDasAlmasCode =
    html.match(/<option value="(\d+)">CRUZ DAS ALMAS<\/option>/i)?.[1] ?? "2909802";

  if (!action || !doubleCheckToken) {
    return null;
  }

  return {
    action,
    doubleCheckToken,
    viewState,
    cruzDasAlmasCode,
  };
}

export function parseSigeducSchoolSelectStep(
  html: string,
  targetAddressFragment = "RUA RUI BARBOSA"
): SigeducSchoolLinkTokens | null {
  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
  const normTarget = normalizeText(targetAddressFragment);
  const targetRow = rows.find((row) =>
    normalizeText(stripTagsAndClean(row)).includes(normTarget)
  );
  if (!targetRow) return null;

  const linkMatch = targetRow.match(
    /jsfcljs\(document\.getElementById\('([^']+)'\),\s*\{'([^']+)':'([^']+)','idEscola':'(\d+)'\}/
  );
  if (!linkMatch) return null;

  const [, formId, paramKey, paramVal, idEscola] = linkMatch;
  const escapedFormId = formId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const formBlock = html.match(
    new RegExp(`<form id="${escapedFormId}"[^>]*action="([^"]+)"[\\s\\S]*?<\\/form>`)
  );
  const action = formBlock?.[1] ?? "";
  const doubleCheckToken =
    formBlock?.[0].match(/name="DOUBLE_CHECK_TOKEN"\s+value="([^"]+)"/)?.[1] ??
    html.match(/name="DOUBLE_CHECK_TOKEN"\s+value="([^"]+)"/)?.[1] ??
    "";
  const viewState =
    html.match(/name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/)?.[1] ?? "j_id2";

  if (!action) return null;

  return {
    action,
    formId,
    paramKey,
    paramVal,
    idEscola,
    doubleCheckToken,
    viewState,
  };
}

function extractTbodyRows(tableHtml: string): string[][] {
  // Usa <tbody> para evitar o bug de <tr> não fechado no <thead> do JSF do SIGEduc.
  const tbody = tableHtml.match(/<tbody[\s\S]*?>([\s\S]*?)<\/tbody>/i)?.[1] ?? tableHtml;
  const trMatches = tbody.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
  const rows: string[][] = [];

  for (const tr of trMatches) {
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
      stripTagsAndClean(m[1])
    );
    if (tds.length >= 2) {
      rows.push(tds);
    }
  }
  return rows;
}

/**
 * Extrai servidores das tabelas "Vagas Acadêmicas" e "Vagas Administrativas"
 * do Relatório de Formação de Servidores do SIGEduc.
 */
export function parseSigeducReportHtml(html: string): SigeducParseResult {
  const tables = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];

  let academicTable = "";
  let adminTable = "";

  for (const tbl of tables) {
    const cleanHead = normalizeText(tbl.slice(0, 600));
    if (
      cleanHead.includes("vagas academicas") ||
      cleanHead.includes("componente curricular")
    ) {
      academicTable = tbl;
    } else if (
      cleanHead.includes("vagas administrativas") ||
      cleanHead.includes("funcao")
    ) {
      adminTable = tbl;
    }
  }

  const byNormalizedName = new Map<string, SigeducStaffMember>();
  const academicSeen = new Set<string>();
  const adminSeen = new Set<string>();
  let ignoredAdminRows = 0;

  if (academicTable) {
    for (const cells of extractTbodyRows(academicTable)) {
      const rawName = cells[0] ?? "";
      const norm = normalizeText(rawName);
      if (!norm || norm === "nome") continue;

      academicSeen.add(norm);
      if (!byNormalizedName.has(norm)) {
        byNormalizedName.set(norm, {
          name: formatName(rawName),
          normalizedName: norm,
          role: "professor",
          sourceRoleLabel: "Professor(a)",
        });
      }
    }
  }

  if (adminTable) {
    for (const cells of extractTbodyRows(adminTable)) {
      const rawName = cells[0] ?? "";
      const rawFuncao = cells[4] ?? "";
      const norm = normalizeText(rawName);
      if (!norm || norm === "nome") continue;

      const mappedRole = classifyAdminFunction(rawFuncao);
      if (!mappedRole) {
        ignoredAdminRows++;
        continue;
      }

      adminSeen.add(norm);
      // Coordenação/Direção prevalece se o servidor também constar como docente.
      byNormalizedName.set(norm, {
        name: formatName(rawName),
        normalizedName: norm,
        role: "admin",
        sourceRoleLabel: rawFuncao || "Coordenação / Direção",
      });
    }
  }

  const staff = Array.from(byNormalizedName.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR")
  );

  return {
    staff,
    academicUniqueCount: academicSeen.size,
    adminMatchedCount: adminSeen.size,
    ignoredAdminRows,
  };
}
