/**
 * Utilitários puros para normalização de nomes e geração de logins do AgendaLab.
 * Sem dependências externas para uso compartilhado no cliente, servidor e testes.
 */

const LOWERCASE_PREPOSITIONS = new Set(["de", "da", "do", "dos", "das", "e"]);

/**
 * Remove acentos, normaliza espaços e converte para minúsculas para comparação
 * segura entre nomes vindos do SIGEduc e nomes cadastrados no Firestore.
 */
export function normalizeForComparison(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Formata um nome completo em Title Case preservando preposições em minúsculo.
 */
export function formatProperName(rawName: string): string {
  return rawName
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .map((w) => {
      if (LOWERCASE_PREPOSITIONS.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
}

/**
 * Gera um login único no formato `primeiro.ultimo`, removendo acentos e
 * desambiguando colisões com sufixo numérico (`maria.santos2`, etc.).
 * Adiciona o login escolhido ao conjunto `existingUsernames`.
 */
export function generateUsernameFromName(
  fullName: string,
  existingUsernames: Set<string>
): string {
  const cleanStr = normalizeForComparison(fullName);

  const parts = cleanStr
    .split(/\s+/)
    .filter((p) => p.length > 2 || !LOWERCASE_PREPOSITIONS.has(p));

  let base = "usuario";
  if (parts.length === 1) {
    base = parts[0].replace(/[^a-z0-9]/g, "");
  } else if (parts.length >= 2) {
    const first = parts[0].replace(/[^a-z0-9]/g, "");
    const last = parts[parts.length - 1].replace(/[^a-z0-9]/g, "");
    base = `${first}.${last}`;
  }

  if (!base) base = "usuario";

  let candidate = base;
  let counter = 2;
  while (existingUsernames.has(candidate)) {
    candidate = `${base}${counter}`;
    counter++;
  }

  existingUsernames.add(candidate);
  return candidate;
}
