import { useContext, useEffect, useState } from 'react'
import { API, useRead } from './control'
import { descriptor, nodeLabel, type Step } from './graph'
import { date, nodeStatus, terminal, type NodeStatus, type Run, type StepOutput } from './run-model'
import { Badge, ErrorNotice, Resource } from './ui'
import './steps.css'

const shortDigest = (digest: string) =>
  digest.startsWith('sha256:') ? `sha256:${digest.slice(7, 15)}…` : `${digest.slice(0, 12)}…`
const shortVersion = (version: string) => version.slice(0, 8)

function liveDetail(status?: NodeStatus) {
  if (!status) return ''
  switch (status.State) {
    case 'RUNNING':
      return 'Running…'
    case 'PENDING':
      return 'Pending'
    case 'WAITING_APPROVAL': {
      const approval = status.Approval
      const decision =
        approval?.Decision === 'approve'
          ? 'Approved'
          : approval?.Decision === 'reject'
            ? 'Rejected'
            : 'Awaiting decision'
      return approval?.Reason
        ? `Waiting for approval — ${decision}. Reason: ${approval.Reason}`
        : `Waiting for approval — ${decision}`
    }
    case 'FAILED':
      return status.Summary ? `Failed: ${status.Summary}` : 'Failed'
    default:
      return ''
  }
}

export function RunSteps({ path, run }: { path: string; run: Run }) {
  const request = useContext(API)!
  const complete = terminal(run.state)
  const list = useRead<StepOutput[]>(`${path}/steps`, (q) => (complete ? false : q.state.error ? 5000 : 2000))
  const { refetch } = list
  const [wasComplete, setWasComplete] = useState(complete)
  useEffect(() => {
    if (complete && !wasComplete) refetch()
    setWasComplete(complete)
  }, [complete, wasComplete, refetch])
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState<Error | null>(null)
  async function download(key: string, target: string, filename: string) {
    if (busy) return
    setBusy(key)
    setError(null)
    setNotice('')
    try {
      const response = await request.file(target, new AbortController().signal)
      const bytes = await response.arrayBuffer()
      const type = response.headers.get('Content-Type') ?? 'application/octet-stream'
      const url = URL.createObjectURL(new Blob([bytes], { type }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice(`Downloaded ${filename}.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error('Download failed.'))
    } finally {
      setBusy('')
    }
  }
  const outputs = list.data ?? []
  const nodes = run.plan.Graph?.nodes ?? []
  const statuses = run.report?.Nodes ?? {}
  return (
    <section className="stack" aria-label="Run steps">
      <div className="actions between">
        <h3>Steps</h3>
        <div className="actions">
          <button onClick={() => refetch()} disabled={list.isFetching}>
            Refresh steps
          </button>
          <button
            onClick={() => download('zip', `${path}/download.zip`, `torveth-run-${run.id}.zip`)}
            disabled={!outputs.length || busy === 'zip'}
          >
            {busy === 'zip' ? 'Downloading ZIP…' : 'Download ZIP'}
          </button>
        </div>
      </div>
      <p>Typed outputs from each workflow node, with live node status and provenance.</p>
      {notice && <p role="status">{notice}</p>}
      <ErrorNotice error={error}>Could not download this file.</ErrorNotice>
      <Resource query={list} name="step outputs">
        {(items) => {
          const byNode = new Map(items.map((output) => [output.node, output]))
          const extras = items.filter((output) => !nodes.some((node) => node.id === output.node))
          return (
            <>
              {!nodes.length && !items.length && <p>This run has no workflow nodes.</p>}
              <div className="steps-list">
                {nodes.map((node) => (
                  <StepCard
                    key={node.id}
                    node={node}
                    label={nodeLabel(node)}
                    status={statuses[node.id]}
                    output={byNode.get(node.id)}
                    path={path}
                    download={download}
                    busy={busy}
                  />
                ))}
                {extras.map((output) => (
                  <StepCard
                    key={output.node}
                    node={{ id: output.node, component: '' }}
                    label={output.node}
                    status={statuses[output.node]}
                    output={output}
                    path={path}
                    download={download}
                    busy={busy}
                  />
                ))}
              </div>
            </>
          )
        }}
      </Resource>
    </section>
  )
}

function StepCard({
  node,
  label,
  status,
  output,
  path,
  download,
  busy,
}: {
  node: Step
  label: string
  status?: NodeStatus
  output?: StepOutput
  path: string
  download: (key: string, target: string, filename: string) => void
  busy: string
}) {
  const component = node.component ? descriptor(node.component) : undefined
  const stepType = component?.step_type || output?.step_type
  const live = liveDetail(status)
  const failed = status?.State === 'FAILED'
  return (
    <article className="card step-card" data-step={node.id} aria-labelledby={`step-${node.id}-title`}>
      <div className="actions between step-head">
        <div className="stack step-title">
          <h3 id={`step-${node.id}-title`}>{label}</h3>
          <small>
            Node {node.id}
            {node.component ? ` / ${node.component}` : ''}
          </small>
          {stepType && <small>Step type: {stepType}</small>}
        </div>
        <Badge value={nodeStatus(status?.State)} />
      </div>
      {live && (
        <p role={failed ? 'alert' : 'status'} className={failed ? 'notice error' : 'step-live'}>
          {live}
        </p>
      )}
      {status?.Summary && !failed && <p className="node-summary">{status.Summary}</p>}
      {failed && !status?.Summary && (
        <p role="alert" className="notice error">
          This step failed.
        </p>
      )}
      {output ? (
        <StepOutputView node={node.id} output={output} path={path} download={download} busy={busy} />
      ) : (
        <p>No step output recorded yet.</p>
      )}
    </article>
  )
}

function StepOutputView({
  node,
  output,
  path,
  download,
  busy,
}: {
  node: string
  output: StepOutput
  path: string
  download: (key: string, target: string, filename: string) => void
  busy: string
}) {
  const base = `${path}/steps/${encodeURIComponent(node)}`
  const files = [
    { key: `${node}:json`, label: 'JSON', target: `${base}/output.json`, filename: `${node}.json` },
    { key: `${node}:md`, label: 'Markdown', target: `${base}/output.md`, filename: `${node}.md` },
    ...(output.csv
      ? [{ key: `${node}:csv`, label: 'CSV', target: `${base}/cases.csv`, filename: `${node}.csv` }]
      : []),
  ]
  return (
    <section className="step-output stack" aria-label={`Step output for ${node}`}>
      <div className="actions between">
        <div className="stack">
          <strong>{output.schema}</strong>
          <small>Schema version {output.schema_version}</small>
        </div>
        <Badge
          value={
            output.available ? { label: 'Available', tone: 'success' } : { label: 'Expired', tone: 'warning' }
          }
        />
      </div>
      {output.summary && <p className="node-summary">{output.summary}</p>}
      <dl className="facts">
        <div>
          <dt>Model</dt>
          <dd>{output.provider ? `${output.provider} / ${output.model}` : 'Deterministic'}</dd>
        </div>
        <div>
          <dt>Agent version</dt>
          <dd>{output.agent_version ? shortVersion(output.agent_version) : 'None'}</dd>
        </div>
        <div>
          <dt>Digest</dt>
          <dd title={output.digest}>{shortDigest(output.digest)}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{output.size_bytes.toLocaleString()} bytes</dd>
        </div>
        <div>
          <dt>Created</dt>
          <dd>{date(output.created_at)}</dd>
        </div>
        <div>
          <dt>Expires</dt>
          <dd>{date(output.expires_at)}</dd>
        </div>
      </dl>
      {output.available ? (
        <div className="actions">
          {files.map((file) => (
            <button
              key={file.key}
              aria-label={`Download ${file.label} for ${node}`}
              disabled={!!busy}
              onClick={() => download(file.key, file.target, file.filename)}
            >
              {file.label}
            </button>
          ))}
        </div>
      ) : (
        <p className="notice warning" role="status">
          Expired. Content was removed; provenance is kept.
        </p>
      )}
    </section>
  )
}
