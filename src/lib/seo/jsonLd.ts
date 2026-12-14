type JsonLdObject = Record<string, unknown>

function isJsonLdObject(value: unknown): value is JsonLdObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function containsSchemaType(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsSchemaType)
  if (!isJsonLdObject(value)) return false

  const type = value['@type']
  if (typeof type === 'string' && type.trim()) return true
  if (Array.isArray(type) && type.some((item) => typeof item === 'string' && item.trim())) return true

  return Object.values(value).some(containsSchemaType)
}

/**
 * Keeps footer structured data compatible with the SEO scanner, which requires
 * parseable JSON-LD with at least one explicit schema type.
 */
export function validateJsonLd(value: unknown): true | string {
  if (typeof value !== 'string' || !value.trim()) {
    return 'Enter valid JSON-LD structured data.'
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return 'JSON-LD must be valid JSON.'
  }

  if (!isJsonLdObject(parsed) && !Array.isArray(parsed)) {
    return 'JSON-LD must be an object or array of objects.'
  }

  if (!containsSchemaType(parsed)) {
    return 'JSON-LD must include at least one @type so SEO reports can identify the schema.'
  }

  return true
}
