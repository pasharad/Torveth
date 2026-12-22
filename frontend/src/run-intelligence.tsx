import { date, terminal, type RunIntelligence } from './run-model'
import { Badge, Resource } from './ui'
import { useRead } from './control'
import './intelligence.css'

export function RunIntelligenceView({ path, runState }: { path: string; runState: string }) {
  const outputs = useRead<RunIntelligence[]>(`${path}/intelligence`, (q) =>
    terminal(runState) ? false : q.state.error ? 5000 : 3000,
  )
  return (
    <Resource query={outputs} name="agent intelligence">
      {(items) =>
        items.length ? (
          <div className="stack">
            {items.map((o, i) => (
              <section
                className="panel stack"
                key={`${o.node}-${o.agent}-${i}`}
                aria-label={`${o.agent} on ${o.node}`}
              >
                <div className="actions between">
                  <h3>{`${o.agent} on ${o.node}`}</h3>
                  <Badge value={{ label: `${o.provider} / ${o.model}` }} />
                </div>
                <p>{o.output.summary}</p>
                {o.output.analysis && <p>{o.output.analysis}</p>}
                <dl className="intel-facts">
                  <div>
                    <dt>Request</dt>
                    <dd>
                      {o.output.method} {o.output.path} on {o.output.target}
                    </dd>
                  </div>
                  <div>
                    <dt>Outcome</dt>
                    <dd>
                      Expected HTTP {o.output.expected}, actual {o.output.actual || '—'} (
                      {o.output.verdict || 'no verdict'})
                    </dd>
                  </div>
                  <div>
                    <dt>Recorded</dt>
                    <dd>{date(o.created_at)}</dd>
                  </div>
                  <div className="span2">
                    <dt>Digest</dt>
                    <dd className="fingerprint">{o.digest}</dd>
                  </div>
                </dl>
                {o.citations?.length > 0 && (
                  <div className="stack">
                    <h4>Citations</h4>
                    {o.citations.map((c, j) => (
                      <div className="citation" key={`${c.document}-${c.chunk}-${j}`}>
                        <strong>{c.title}</strong> <span>v{c.version}</span> / chunk {c.chunk}
                        <p>{c.excerpt}</p>
                        <small className="wrap">
                          Source {c.source} / Document {c.document} /{' '}
                          <span className="fingerprint">{c.digest}</span>
                        </small>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        ) : (
          <p className="panel">
            No agent intelligence recorded for this run yet. Outputs appear as agent steps complete.
          </p>
        )
      }
    </Resource>
  )
}
