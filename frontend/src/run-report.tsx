import { useState } from 'react'
import { runStatus, testRows, testStatus, date, type Run, type TestRow } from './run-model'
import { Badge, Dialog } from './ui'

export function RunReport({ run, stale }: { run: Run; stale: boolean }) {
  const rows = testRows(run)
  const [selected, setSelected] = useState<string>()
  const [notice, setNotice] = useState('')
  const current = rows.find((r) => r.id === selected)
  const passed = rows.filter((r) => r.evidence?.Verdict === 'PASS').length
  const failed = rows.filter((r) => r.evidence?.Verdict === 'FAIL').length
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `torveth-run-${run.id}.json`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice('JSON download requested for this run projection.')
  }
  return (
    <section className="stack" aria-label="Test report">
      <div className="panel stack">
        <div className="actions between">
          <h3>Test report</h3>
          <button onClick={download} disabled={stale}>
            Export report JSON
          </button>
        </div>
        <p>
          Each row represents an HTTP node in the pinned workflow. The export contains the current run
          projection, including the plan and collected evidence.
        </p>
        <div className="actions">
          <Badge value={{ label: `${passed} passed`, tone: 'success' }} />
          <Badge value={{ label: `${failed} failed`, tone: failed ? 'error' : undefined }} />
          <Badge value={{ label: `${rows.length - passed - failed} without a verdict` }} />
        </div>
        {notice && <p role="status">{notice}</p>}
      </div>
      {!rows.length && <p>No HTTP nodes in this workflow version.</p>}
      {!run.report && rows.length > 0 && (
        <p>No test evidence in this projection. Run status: {runStatus(run.state).label}.</p>
      )}
      {rows.map((row) => (
        <button className="card evidence-row" key={row.id} onClick={() => setSelected(row.id)}>
          <span className="actions between">
            <strong>{row.test ? `${row.test.Method} ${row.test.Path}` : row.id}</strong>
            <Badge value={testStatus(row)} />
          </span>
          {row.test && (
            <small>
              Node {row.id} / {row.test.Target}
            </small>
          )}
          <span>
            {row.evidence
              ? 'View evidence'
              : row.state === 'SKIPPED'
                ? 'No evidence collected'
                : 'Evidence unavailable'}
          </span>
        </button>
      ))}
      {current && (
        <EvidenceDrawer row={current} updated={run.updated_at} close={() => setSelected(undefined)} />
      )}
    </section>
  )
}

function EvidenceDrawer({ row, updated, close }: { row: TestRow; updated: string; close: () => void }) {
  return (
    <Dialog variant="evidence-drawer" title="Test evidence" close={close}>
      <Badge value={testStatus(row)} />
      <h3>{row.test ? `${row.test.Method} ${row.test.Path}` : `HTTP node ${row.id}`}</h3>
      <div className="comparison">
        <section className="notice">
          <h3>Expected</h3>
          <p>{row.test ? `HTTP ${row.test.Expected}` : 'Unavailable'}</p>
        </section>
        <section className={`notice ${row.evidence?.Verdict === 'FAIL' ? 'error' : ''}`}>
          <h3>Actual</h3>
          <p>{row.evidence ? `HTTP ${row.evidence.Actual}` : 'Unavailable'}</p>
        </section>
      </div>
      {row.summary && (
        <section>
          <h3>Triage summary</h3>
          <p className="node-summary">{row.summary}</p>
        </section>
      )}
      <section className="notice">
        <h3>Evidence metadata</h3>
        <dl className="facts">
          <div>
            <dt>Node</dt>
            <dd>{row.id}</dd>
          </div>
          <div>
            <dt>Projection updated</dt>
            <dd>{date(updated)}</dd>
          </div>
          {row.test && (
            <div>
              <dt>Source target</dt>
              <dd>{row.test.Target}</dd>
            </div>
          )}
          {row.evidence && (
            <div>
              <dt>Response body digest</dt>
              <dd>{row.evidence.BodyDigest}</dd>
            </div>
          )}
        </dl>
      </section>
      <p>
        {row.evidence
          ? 'The Control projection exposes the response status and body digest. The response body is unavailable.'
          : 'This projection contains no response evidence for this node.'}
      </p>
      <div>
        <button onClick={close}>Close</button>
      </div>
    </Dialog>
  )
}
