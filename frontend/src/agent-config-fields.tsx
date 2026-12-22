import { useId } from 'react'
import { type ConfigField, type ConfigInput } from './agent-config'

export function AgentConfigFields({
  fields,
  values,
  change,
  errors,
  busy,
}: {
  fields: ConfigField[]
  values: ConfigInput
  change: (key: string, value: string | undefined) => void
  errors: Map<string, string>
  busy: boolean
}) {
  const id = useId()
  return (
    <section className="stack" aria-label="Agent configuration">
      <div>
        <h3>Agent configuration</h3>
        <p>Values are saved with this version and visible to workspace readers. Do not enter secrets.</p>
      </div>
      {!fields.length && <p>This agent declares no configuration fields.</p>}
      {fields.map((field, i) => {
        const fieldId = `${id}-${i}`,
          helpId = `${fieldId}-help`,
          errorId = `${fieldId}-error`
        const value = Object.hasOwn(values, field.key) ? values[field.key] : undefined
        const error = errors.get(field.key)
        const help = [
          field.description,
          field.type === 'string' && field.maxLength !== undefined
            ? `At most ${field.maxLength} characters.`
            : undefined,
          field.type === 'integer'
            ? field.minimum !== undefined && field.maximum !== undefined
              ? `Whole number from ${field.minimum} to ${field.maximum}.`
              : field.minimum !== undefined
                ? `Whole number, minimum ${field.minimum}.`
                : field.maximum !== undefined
                  ? `Whole number, maximum ${field.maximum}.`
                  : 'Whole number.'
            : undefined,
        ]
          .filter(Boolean)
          .join(' ')
        const props = {
          id: fieldId,
          disabled: busy,
          required: field.required,
          'aria-required': field.required,
          'aria-invalid': !!error,
          'aria-describedby': [help && helpId, error && errorId].filter(Boolean).join(' ') || undefined,
        }
        return (
          <div key={field.key} className="config-field">
            <label htmlFor={fieldId}>
              {field.key}
              {field.required ? ' *' : ''}
            </label>
            {field.type === 'boolean' ? (
              <select
                {...props}
                value={value ?? ''}
                onChange={(e) => change(field.key, e.target.value || undefined)}
              >
                <option value="">{field.required ? 'Choose a value' : 'Omit from config'}</option>
                <option value="true">True</option>
                <option value="false">False</option>
              </select>
            ) : field.type === 'integer' ? (
              <input
                {...props}
                type="text"
                inputMode="numeric"
                value={value ?? ''}
                onChange={(e) => change(field.key, e.target.value || undefined)}
              />
            ) : (
              <input
                {...props}
                type="text"
                value={value ?? ''}
                autoComplete="off"
                placeholder={field.required ? undefined : 'Omitted when unset'}
                onChange={(e) => change(field.key, e.target.value)}
                required={undefined}
              />
            )}
            {help && <small id={helpId}>{help}</small>}
            {error && (
              <small id={errorId} className="config-error">
                {error}
              </small>
            )}
            {field.type === 'string' && (!field.required || value === undefined) && (
              <div className="actions">
                {value === undefined ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      change(field.key, '')
                      document.getElementById(fieldId)?.focus()
                    }}
                    aria-label={`Set ${field.key} to an empty string`}
                  >
                    Set empty string
                  </button>
                ) : (
                  !field.required && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        change(field.key, undefined)
                        document.getElementById(fieldId)?.focus()
                      }}
                      aria-label={`Omit ${field.key}`}
                    >
                      Omit value
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
