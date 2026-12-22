import { isRecord } from './plugin'
import './plugins.css'

export function AgentConfigSummary({ config }: { config: unknown }) {
  if (!isRecord(config)) return <p>No agent configuration was recorded.</p>
  const entries = Object.entries(config)
  if (!entries.length) return <p>No configuration values were saved.</p>
  return (
    <dl className="facts plugin-facts">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>
            {typeof value === 'string' ? (value === '' ? 'Empty string' : value) : JSON.stringify(value)}
          </dd>
        </div>
      ))}
    </dl>
  )
}
