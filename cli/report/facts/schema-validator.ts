/** A JSON Schema node, limited to the keywords Tracemill's own schemas use. */
export interface SchemaNode {
  type?: string | string[]
  const?: unknown
  enum?: unknown[]
  required?: string[]
  properties?: Record<string, SchemaNode>
  additionalProperties?: boolean
  items?: SchemaNode
  pattern?: string
  minimum?: number
  [other: string]: unknown
}

/**
 * Checks a value against a small subset of JSON Schema (type, const, enum, required, properties,
 * additionalProperties: false, items, pattern, minimum). Unknown keywords are ignored. No dependency.
 */
export class SchemaValidator {
  static errors(value: unknown, schema: SchemaNode, path = '$'): string[] {
    const out: string[] = []
    if (schema.const !== undefined && value !== schema.const) out.push(`${path}: must be ${JSON.stringify(schema.const)}`)
    if (schema.enum && !schema.enum.includes(value)) out.push(`${path}: must be one of ${schema.enum.join(', ')}`)
    if (schema.type !== undefined) {
      const types = Array.isArray(schema.type) ? schema.type : [schema.type]
      if (!types.some((t) => SchemaValidator.is(value, t))) {
        out.push(`${path}: must be ${types.join(' or ')}`)
        return out
      }
    }
    if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${path}: does not match ${schema.pattern}`)
    if (typeof value === 'number' && schema.minimum !== undefined && value < schema.minimum) out.push(`${path}: below ${schema.minimum}`)
    if (Array.isArray(value) && schema.items) {
      value.forEach((v, i) => out.push(...SchemaValidator.errors(v, schema.items!, `${path}[${i}]`)))
    }
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const obj = value as Record<string, unknown>
      for (const key of schema.required ?? []) if (!(key in obj)) out.push(`${path}.${key}: missing`)
      for (const [key, v] of Object.entries(obj)) {
        const sub = schema.properties?.[key]
        if (sub) out.push(...SchemaValidator.errors(v, sub, `${path}.${key}`))
        else if (schema.additionalProperties === false) out.push(`${path}.${key}: not allowed`)
      }
    }
    return out
  }

  private static is(value: unknown, type: string): boolean {
    switch (type) {
      case 'null': return value === null
      case 'array': return Array.isArray(value)
      case 'object': return value !== null && typeof value === 'object' && !Array.isArray(value)
      case 'integer': return typeof value === 'number' && Number.isInteger(value)
      case 'number': return typeof value === 'number' && Number.isFinite(value)
      default: return typeof value === type
    }
  }
}
