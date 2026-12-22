import { isRecord } from './plugin'

export type ConfigValue = string | boolean | number
export type AgentConfig = Record<string, ConfigValue>
export type ConfigField = { key: string; required: boolean; description?: string } & (
  | { type: 'string'; maxLength?: number }
  | { type: 'boolean' }
  | { type: 'integer'; minimum?: number; maximum?: number }
)
export type ConfigInput = Record<string, string | undefined>
const defaultStringLimit = 256
const minInteger = -2147483648
const maxInteger = 2147483647

export function configFields(schema: unknown): ConfigField[] | undefined {
  if (schema == null) return []
  if (
    !isRecord(schema) ||
    schema.type !== 'object' ||
    !isRecord(schema.properties) ||
    schema.additionalProperties !== false
  )
    return
  const required = schema.required ?? []
  if (
    !Array.isArray(required) ||
    required.some((k) => typeof k !== 'string' || !Object.hasOwn(schema.properties as object, k))
  )
    return
  const fields: ConfigField[] = []
  for (const [key, property] of Object.entries(schema.properties)) {
    if (!isRecord(property)) return
    const base = {
      key,
      required: required.includes(key),
      description: typeof property.description === 'string' ? property.description : undefined,
    }
    switch (property.type) {
      case 'string': {
        const max = property.maxLength
        if (
          max !== undefined &&
          (typeof max !== 'number' || !Number.isInteger(max) || max < 1 || max > defaultStringLimit)
        )
          return
        fields.push({ ...base, type: 'string', maxLength: max ?? defaultStringLimit })
        break
      }
      case 'boolean':
        fields.push({ ...base, type: 'boolean' })
        break
      case 'integer': {
        const min = property.minimum,
          max = property.maximum
        const bound = (value: unknown): value is number | undefined =>
          value === undefined || (typeof value === 'number' && Number.isSafeInteger(value))
        if (!bound(min) || !bound(max) || (min !== undefined && max !== undefined && min > max)) return
        fields.push({ ...base, type: 'integer', minimum: min, maximum: max })
        break
      }
      default:
        return
    }
  }
  return fields
}

export function compileConfig(fields: ConfigField[], values: ConfigInput) {
  const entries: [string, ConfigValue][] = []
  const errors: [string, string][] = []
  for (const field of fields) {
    const raw = Object.hasOwn(values, field.key) ? values[field.key] : undefined
    if (raw === undefined || (raw === '' && field.type !== 'string')) {
      if (field.required) errors.push([field.key, 'This field is required.'])
      continue
    }
    if (field.type === 'string') {
      if (field.maxLength !== undefined && [...raw].length > field.maxLength)
        errors.push([field.key, `Use at most ${field.maxLength} characters.`])
      else entries.push([field.key, raw])
    } else if (field.type === 'boolean') {
      if (raw !== 'true' && raw !== 'false') errors.push([field.key, 'Choose true or false.'])
      else entries.push([field.key, raw === 'true'])
    } else {
      const number = Number(raw)
      if (!/^[+-]?\d+$/.test(raw) || !Number.isInteger(number))
        errors.push([field.key, 'Enter a whole number.'])
      else if (number < minInteger || number > maxInteger)
        errors.push([field.key, 'Use a whole number from −2,147,483,648 to 2,147,483,647.'])
      else if (field.minimum !== undefined && number < field.minimum)
        errors.push([field.key, `Use a value of at least ${field.minimum}.`])
      else if (field.maximum !== undefined && number > field.maximum)
        errors.push([field.key, `Use a value no greater than ${field.maximum}.`])
      else entries.push([field.key, number])
    }
  }
  const config = Object.fromEntries(entries) as AgentConfig
  const tooLarge = new TextEncoder().encode(JSON.stringify(config)).length > 4096
  return { config, errors: new Map(errors), tooLarge }
}
