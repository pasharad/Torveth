import { expect, it } from 'vitest'
import { compileConfig, configFields } from './agent-config'

const schema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    label: { type: 'string', maxLength: 2 },
    enabled: { type: 'boolean' },
    attempts: { type: 'integer', minimum: -2, maximum: 5 },
    ignored: { type: 'string' },
  },
  required: ['label', 'enabled'],
}

it('submits typed primitives, keeps an explicit empty string and omits unset optional fields', () => {
  const fields = configFields(schema)!
  const result = compileConfig(fields, { label: '', enabled: 'false', attempts: '0', unexpected: 'not sent' })
  expect(result.config).toEqual({ label: '', enabled: false, attempts: 0 })
  expect(result.errors.size).toBe(0)
  expect(compileConfig(fields, { label: '🧪🧪', enabled: 'true', attempts: '-2' }).errors.size).toBe(0)
})

it('reports required, length, numeric range and type problems', () => {
  const fields = configFields(schema)!
  expect([...compileConfig(fields, { label: 'too long', attempts: '6' }).errors]).toEqual([
    ['label', 'Use at most 2 characters.'],
    ['enabled', 'This field is required.'],
    ['attempts', 'Use a value no greater than 5.'],
  ])
  expect(compileConfig(fields, { attempts: '1.5', enabled: 'maybe' }).errors.size).toBe(3)
  expect(compileConfig(fields, { attempts: '9007199254740993' }).errors.get('attempts')).toMatch(
    /2,147,483,647/,
  )
})

it('accepts an omitted configuration schema and rejects unsupported definitions', () => {
  expect(compileConfig(configFields(undefined)!, {}).config).toEqual({})
  expect(configFields({ ...schema, additionalProperties: true })).toBeUndefined()
  expect(configFields({ ...schema, required: ['missing'] })).toBeUndefined()
  expect(configFields({ ...schema, properties: { label: { type: 'array' } } })).toBeUndefined()
})

it('checks Control’s size and default string bounds', () => {
  const properties = Object.fromEntries(
    Array.from({ length: 5 }, (_, i) => [`field${i}`, { type: 'string' }]),
  )
  const fields = configFields({ ...schema, properties, required: [] })!
  const values = Object.fromEntries(Object.keys(properties).map((key) => [key, '🧪'.repeat(256)]))
  expect(compileConfig(fields, values).tooLarge).toBe(true)
  expect(compileConfig(fields, { field0: 'x'.repeat(257) }).errors.get('field0')).toMatch(/256/)
})
