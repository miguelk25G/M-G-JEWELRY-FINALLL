/**
 * Shared gemstone display, normalization, and bilingual translation utilities
 * for M&G Jewelry storefront and Admin panel.
 */

export const STONE_TYPE_PRESETS = [
  "None",
  "Natural Diamond",
  "Lab-Grown Diamond",
  "Natural Emerald",
  "Lab-Grown Emerald",
  "Natural Ruby",
  "Natural Sapphire",
  "Emerald & Diamond",
] as const

export type GemstoneLocale = "en" | "es" | string

interface BilingualLabel {
  en: string
  es: string
}

/**
 * Exact-match translations for recognized single gemstone phrases (EN & ES inputs).
 */
const EXACT_GEMSTONE_MAP: Record<string, BilingualLabel> = {
  // Legacy backward-compatible codes
  natural: { en: "Natural Diamond", es: "Diamante Natural" },
  lab: { en: "Lab-Grown Diamond", es: "Diamante de Laboratorio" },
  "lab-grown": { en: "Lab-Grown Diamond", es: "Diamante de Laboratorio" },
  "lab grown": { en: "Lab-Grown Diamond", es: "Diamante de Laboratorio" },

  // Diamonds
  diamond: { en: "Diamond", es: "Diamante" },
  diamonds: { en: "Diamonds", es: "Diamantes" },
  diamante: { en: "Diamond", es: "Diamante" },
  diamantes: { en: "Diamonds", es: "Diamantes" },
  "natural diamond": { en: "Natural Diamond", es: "Diamante Natural" },
  "natural diamonds": { en: "Natural Diamonds", es: "Diamantes Naturales" },
  "diamante natural": { en: "Natural Diamond", es: "Diamante Natural" },
  "diamantes naturales": { en: "Natural Diamonds", es: "Diamantes Naturales" },
  "lab-grown diamond": { en: "Lab-Grown Diamond", es: "Diamante de Laboratorio" },
  "lab grown diamond": { en: "Lab-Grown Diamond", es: "Diamante de Laboratorio" },
  "lab diamond": { en: "Lab-Grown Diamond", es: "Diamante de Laboratorio" },
  "lab-grown diamonds": { en: "Lab-Grown Diamonds", es: "Diamantes de Laboratorio" },
  "lab grown diamonds": { en: "Lab-Grown Diamonds", es: "Diamantes de Laboratorio" },
  "diamante de laboratorio": { en: "Lab-Grown Diamond", es: "Diamante de Laboratorio" },
  "diamantes de laboratorio": { en: "Lab-Grown Diamonds", es: "Diamantes de Laboratorio" },
  "diamante cultivado": { en: "Lab-Grown Diamond", es: "Diamante de Laboratorio" },

  // Emeralds
  emerald: { en: "Emerald", es: "Esmeralda" },
  emeralds: { en: "Emeralds", es: "Esmeraldas" },
  esmeralda: { en: "Emerald", es: "Esmeralda" },
  esmeraldas: { en: "Emeralds", es: "Esmeraldas" },
  "natural emerald": { en: "Natural Emerald", es: "Esmeralda Natural" },
  "natural emeralds": { en: "Natural Emeralds", es: "Esmeraldas Naturales" },
  "esmeralda natural": { en: "Natural Emerald", es: "Esmeralda Natural" },
  "esmeraldas naturales": { en: "Natural Emeralds", es: "Esmeraldas Naturales" },
  "lab-grown emerald": { en: "Lab-Grown Emerald", es: "Esmeralda de Laboratorio" },
  "lab grown emerald": { en: "Lab-Grown Emerald", es: "Esmeralda de Laboratorio" },
  "lab emerald": { en: "Lab-Grown Emerald", es: "Esmeralda de Laboratorio" },
  "esmeralda de laboratorio": { en: "Lab-Grown Emerald", es: "Esmeralda de Laboratorio" },
  "colombian emerald": { en: "Colombian Emerald", es: "Esmeralda Colombiana" },
  "esmeralda colombiana": { en: "Colombian Emerald", es: "Esmeralda Colombiana" },
  "natural colombian emerald": {
    en: "Natural Colombian Emerald",
    es: "Esmeralda Colombiana Natural",
  },
  "esmeralda colombiana natural": {
    en: "Natural Colombian Emerald",
    es: "Esmeralda Colombiana Natural",
  },

  // Rubies
  ruby: { en: "Ruby", es: "Rubí" },
  rubies: { en: "Rubies", es: "Rubíes" },
  rubi: { en: "Ruby", es: "Rubí" },
  "rubí": { en: "Ruby", es: "Rubí" },
  "rubíes": { en: "Rubies", es: "Rubíes" },
  "natural ruby": { en: "Natural Ruby", es: "Rubí Natural" },
  "rubí natural": { en: "Natural Ruby", es: "Rubí Natural" },
  "rubi natural": { en: "Natural Ruby", es: "Rubí Natural" },
  "lab-grown ruby": { en: "Lab-Grown Ruby", es: "Rubí de Laboratorio" },
  "lab grown ruby": { en: "Lab-Grown Ruby", es: "Rubí de Laboratorio" },
  "lab ruby": { en: "Lab-Grown Ruby", es: "Rubí de Laboratorio" },
  "rubí de laboratorio": { en: "Lab-Grown Ruby", es: "Rubí de Laboratorio" },

  // Sapphires
  sapphire: { en: "Sapphire", es: "Zafiro" },
  sapphires: { en: "Sapphires", es: "Zafiros" },
  zafiro: { en: "Sapphire", es: "Zafiro" },
  zafiros: { en: "Sapphires", es: "Zafiros" },
  "natural sapphire": { en: "Natural Sapphire", es: "Zafiro Natural" },
  "zafiro natural": { en: "Natural Sapphire", es: "Zafiro Natural" },
  "lab-grown sapphire": { en: "Lab-Grown Sapphire", es: "Zafiro de Laboratorio" },
  "lab grown sapphire": { en: "Lab-Grown Sapphire", es: "Zafiro de Laboratorio" },
  "lab sapphire": { en: "Lab-Grown Sapphire", es: "Zafiro de Laboratorio" },
  "zafiro de laboratorio": { en: "Lab-Grown Sapphire", es: "Zafiro de Laboratorio" },
  "blue sapphire": { en: "Blue Sapphire", es: "Zafiro Azul" },
  "zafiro azul": { en: "Blue Sapphire", es: "Zafiro Azul" },
  "pink sapphire": { en: "Pink Sapphire", es: "Zafiro Rosa" },
  "zafiro rosa": { en: "Pink Sapphire", es: "Zafiro Rosa" },

  // Other fine jewelry gemstones
  moissanite: { en: "Moissanite", es: "Moisanita" },
  moisanita: { en: "Moissanite", es: "Moisanita" },
  amethyst: { en: "Amethyst", es: "Amatista" },
  amatista: { en: "Amethyst", es: "Amatista" },
  topaz: { en: "Topaz", es: "Topacio" },
  topacio: { en: "Topaz", es: "Topacio" },
  "blue topaz": { en: "Blue Topaz", es: "Topacio Azul" },
  "topacio azul": { en: "Blue Topaz", es: "Topacio Azul" },
  pearl: { en: "Pearl", es: "Perla" },
  pearls: { en: "Pearls", es: "Perlas" },
  perla: { en: "Pearl", es: "Perla" },
  perlas: { en: "Pearls", es: "Perlas" },
  opal: { en: "Opal", es: "Ópalo" },
  "ópalo": { en: "Opal", es: "Ópalo" },
  opalo: { en: "Opal", es: "Ópalo" },
  aquamarine: { en: "Aquamarine", es: "Aguamarina" },
  aguamarina: { en: "Aquamarine", es: "Aguamarina" },
  garnet: { en: "Garnet", es: "Granate" },
  granate: { en: "Garnet", es: "Granate" },
  citrine: { en: "Citrine", es: "Citrino" },
  citrino: { en: "Citrine", es: "Citrino" },
  peridot: { en: "Peridot", es: "Peridoto" },
  peridoto: { en: "Peridot", es: "Peridoto" },
  tanzanite: { en: "Tanzanite", es: "Tanzanita" },
  tanzanita: { en: "Tanzanite", es: "Tanzanita" },
  tourmaline: { en: "Tourmaline", es: "Turmalina" },
  turmalina: { en: "Tourmaline", es: "Turmalina" },
  onyx: { en: "Onyx", es: "Ónix" },
  "ónix": { en: "Onyx", es: "Ónix" },
  onix: { en: "Onyx", es: "Ónix" },
  turquoise: { en: "Turquoise", es: "Turquesa" },
  turquesa: { en: "Turquoise", es: "Turquesa" },
  morganite: { en: "Morganite", es: "Morganita" },
  morganita: { en: "Morganite", es: "Morganita" },
  alexandrite: { en: "Alexandrite", es: "Alejandrita" },
  alejandrita: { en: "Alexandrite", es: "Alejandrita" },
  "cubic zirconia": { en: "Cubic Zirconia", es: "Circonita Cúbica" },
  "circonita cúbica": { en: "Cubic Zirconia", es: "Circonita Cúbica" },
  gemstone: { en: "Gemstone", es: "Piedra Preciosa" },
  "piedra preciosa": { en: "Gemstone", es: "Piedra Preciosa" },
}

/**
 * Returns true if the stoneType value represents "no gemstone" and should be hidden.
 */
export function isNoStoneType(stoneType?: string | null): boolean {
  if (stoneType === undefined || stoneType === null) return true
  const normalized = String(stoneType).trim().toLowerCase()
  return normalized === "" || normalized === "none"
}

/**
 * Normalizes a stoneType value submitted from Admin forms before saving to DB.
 * - Empty, whitespace, or "None" (case-insensitive) -> "none"
 * - Any other value -> trimmed verbatim string (never restricts custom gemstones)
 */
export function normalizeStoneTypeInput(stoneType?: string | null): string {
  if (isNoStoneType(stoneType)) return "none"
  return String(stoneType).trim().replace(/\s+/g, " ")
}

/**
 * Translates a single gemstone segment (e.g., "Natural Emerald", "lab", "Ruby", "Custom Stone").
 */
function translateSingleGemstoneSegment(segment: string, isSpanish: boolean): string {
  const clean = segment.trim().replace(/\s+/g, " ")
  if (!clean) return ""
  const lower = clean.toLowerCase()

  const exact = EXACT_GEMSTONE_MAP[lower]
  if (exact) {
    return isSpanish ? exact.es : exact.en
  }

  // Composable qualifiers: "Natural <stone>" or "Lab-Grown <stone>" / "Lab <stone>"
  const naturalMatch = lower.match(/^natural\s+(.+)$/)
  if (naturalMatch) {
    const base = EXACT_GEMSTONE_MAP[naturalMatch[1].trim()]
    if (base) {
      return isSpanish ? `${base.es} Natural` : `Natural ${base.en}`
    }
  }

  const labMatch = lower.match(/^(?:lab[- ]?grown|lab)\s+(.+)$/)
  if (labMatch) {
    const base = EXACT_GEMSTONE_MAP[labMatch[1].trim()]
    if (base) {
      return isSpanish ? `${base.es} de Laboratorio` : `Lab-Grown ${base.en}`
    }
  }

  // Spanish trailing qualifiers: "<piedra> natural" / "<piedra> de laboratorio"
  const esNaturalMatch = lower.match(/^(.+?)\s+natural$/)
  if (esNaturalMatch) {
    const base = EXACT_GEMSTONE_MAP[esNaturalMatch[1].trim()]
    if (base) {
      return isSpanish ? `${base.es} Natural` : `Natural ${base.en}`
    }
  }

  const esLabMatch = lower.match(/^(.+?)\s+de\s+laboratorio$/)
  if (esLabMatch) {
    const base = EXACT_GEMSTONE_MAP[esLabMatch[1].trim()]
    if (base) {
      return isSpanish ? `${base.es} de Laboratorio` : `Lab-Grown ${base.en}`
    }
  }

  // Unrecognized / custom gemstone name: preserve exactly as saved by Admin (never append "Diamond")
  return clean
}

/**
 * Formats a product's stoneType for storefront display in EN or ES.
 * - Returns null when stoneType is "none", empty, or null (caller should hide the gemstone label).
 * - Preserves legacy compatibility: "natural" -> Natural Diamond, "lab" -> Lab-Grown Diamond.
 * - Supports multi-gemstone combinations such as "Emerald & Diamond" -> "Esmeralda y Diamante".
 * - Never appends "Diamond" or "diamante" to other gemstones or custom values.
 */
export function formatGemstoneDisplay(
  stoneType?: string | null,
  locale: GemstoneLocale = "en"
): string | null {
  if (isNoStoneType(stoneType)) return null

  const clean = String(stoneType).trim().replace(/\s+/g, " ")
  const isSpanish = String(locale || "en").toLowerCase().startsWith("es")

  // First check exact single-value match
  const exact = EXACT_GEMSTONE_MAP[clean.toLowerCase()]
  if (exact) {
    return isSpanish ? exact.es : exact.en
  }

  // Split multi-gemstone combinations (e.g. "Emerald & Diamond", "Ruby, Sapphire & Diamond", "Emerald + Diamond")
  const parts = clean
    .split(/\s*(?:&|\+|\/|,|\band\b|\by\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean)

  if (parts.length <= 1) {
    const single = translateSingleGemstoneSegment(clean, isSpanish)
    return single || null
  }

  const translated = parts
    .map((part) => translateSingleGemstoneSegment(part, isSpanish))
    .filter(Boolean)

  if (translated.length === 0) return null
  if (translated.length === 1) return translated[0]

  const conj = isSpanish ? " y " : " & "
  if (translated.length === 2) {
    return `${translated[0]}${conj}${translated[1]}`
  }

  return `${translated.slice(0, -1).join(", ")}${conj}${translated[translated.length - 1]}`
}

/**
 * Returns a canonical lowercase grouping key for filtering products by gemstone
 * so legacy values (e.g. "natural") group cleanly with modern values ("Natural Diamond").
 */
export function getCanonicalStoneFilterKey(stoneType?: string | null): string {
  if (isNoStoneType(stoneType)) return "none"
  const canonicalEn = formatGemstoneDisplay(stoneType, "en")
  return (canonicalEn || String(stoneType).trim()).toLowerCase()
}

/**
 * Checks whether an Admin stoneType input value matches a quick-selection preset pill
 * (including legacy aliases like "natural" -> "Natural Diamond" and "lab" -> "Lab-Grown Diamond").
 */
export function doesStoneTypeMatchPreset(
  stoneType: string | null | undefined,
  preset: string
): boolean {
  const cleanVal = String(stoneType ?? "").trim().toLowerCase()
  const cleanPreset = preset.trim().toLowerCase()
  if (cleanPreset === "none") {
    return cleanVal === "" || cleanVal === "none"
  }
  if (cleanVal === cleanPreset) return true
  if (cleanVal === "natural" && cleanPreset === "natural diamond") return true
  if (
    (cleanVal === "lab" || cleanVal === "lab-grown" || cleanVal === "lab grown") &&
    cleanPreset === "lab-grown diamond"
  ) {
    return true
  }
  return false
}
