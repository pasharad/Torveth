import { useContext, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { API, ControlError, useRead } from './control'
import {
  artifactError,
  artifactState,
  fileName,
  formats,
  readArtifact,
  type Artifact,
  type ArtifactContent,
} from './artifact'
import { adapterLabel } from './gateway'
import { date, terminal } from './run-model'
import { Badge, Dialog, ErrorNotice, Resource } from './ui'
import './artifacts.css'

export function RunArtifacts({ path, runState }: { path: string; runState: string }) {
  const endpoint = `${path}/artifacts`
  const complete = terminal(runState)
  const list = useRead<Artifact[]>(endpoint, (q) => (complete ? false : q.state.error ? 6000 : 3000))
  const { refetch } = list
  const [selected, setSelected] = useState<string>()
  const [now, setNow] = useState(() => Date.now())
  const [wasComplete, setWasComplete] = useState(complete)
  useEffect(() => {
    if (complete && !wasComplete) refetch()
    setWasComplete(complete)
  }, [complete, wasComplete, refetch])
  // Expiry is local; completed runs require no background reads.
  useEffect(() => {
    const next = Math.min(
      ...(list.data ?? []).map((a) => Date.parse(a.expires_at)).filter((expiry) => expiry > now),
    )
    if (!Number.isFinite(next)) return
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(2_147_483_647, Math.max(0, next - Date.now() + 1)),
    )
    return () => window.clearTimeout(timer)
  }, [list.data, now])
  return (
    <section className="stack" aria-label="Run artifacts">
      <div className="actions between">
        <h3>Run artifacts</h3>
        <button disabled={list.isFetching} onClick={() => refetch()}>
          Refresh artifacts
        </button>
      </div>
      <p>
        Files are available until their expiry time. Each file is linked to the job and runner that produced
        it.
      </p>
      <Resource query={list} name="artifacts">
        {(items) => {
          const item = items.find((a) => a.id === selected)
          return (
            <>
              {!items.length && (
                <p>
                  {complete
                    ? 'No artifacts were recorded for this run.'
                    : 'No artifacts yet. The list refreshes while the run is active.'}
                </p>
              )}
              {items.map((artifact) => {
                const state = artifactState(artifact, now)
                return (
                  <button
                    className="card artifact-row"
                    key={artifact.id}
                    onClick={() => setSelected(artifact.id)}
                  >
                    <span className="actions between">
                      <strong>
                        {formats[artifact.kind]?.name ?? 'Artifact'} / {artifact.node}
                      </strong>
                      <Badge value={{ label: state, tone: state === 'Available' ? 'success' : 'warning' }} />
                    </span>
                    <span>
                      {adapterLabel(artifact.adapter)} / {artifact.mode} / {artifact.target}
                    </span>
                    <small>
                      {artifact.size_bytes.toLocaleString()} bytes.{' '}
                      {state === 'Expired' ? 'Expired' : 'Expires'} {date(artifact.expires_at)}
                    </small>
                  </button>
                )
              })}
              {item && (
                <ArtifactDrawer
                  item={item}
                  endpoint={endpoint}
                  now={now}
                  close={() => setSelected(undefined)}
                />
              )}
            </>
          )
        }}
      </Resource>
    </section>
  )
}

function ArtifactDrawer({
  item,
  endpoint,
  now,
  close,
}: {
  item: Artifact
  endpoint: string
  now: number
  close: () => void
}) {
  const state = artifactState(item, now)
  return (
    <Dialog
      title={`${formats[item.kind]?.name ?? 'Artifact'} details`}
      variant="evidence-drawer"
      close={close}
    >
      <div className="actions between">
        <strong>Node {item.node}</strong>
        <button onClick={close}>Close</button>
      </div>
      {state === 'Available' ? (
        <ArtifactFile item={item} endpoint={endpoint} />
      ) : (
        <p className="notice warning" role="status">
          {state}. Preview and download are unavailable.
        </p>
      )}
      <section className="notice stack">
        <h3>Provenance</h3>
        <dl className="facts">
          <div>
            <dt>Target alias</dt>
            <dd>{item.target}</dd>
          </div>
          <div>
            <dt>Adapter</dt>
            <dd>{adapterLabel(item.adapter)}</dd>
          </div>
          <div>
            <dt>Mode</dt>
            <dd>{item.mode}</dd>
          </div>
          <div>
            <dt>Runner</dt>
            <dd>{item.runner}</dd>
          </div>
          <div>
            <dt>Job ID</dt>
            <dd>{item.job}</dd>
          </div>
          <div>
            <dt>Artifact ID</dt>
            <dd>{item.id}</dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd>{date(item.created_at)}</dd>
          </div>
          <div>
            <dt>Expires</dt>
            <dd>{date(item.expires_at)}</dd>
          </div>
          <div>
            <dt>Media type</dt>
            <dd>{item.media_type}</dd>
          </div>
          <div>
            <dt>Size</dt>
            <dd>{item.size_bytes.toLocaleString()} bytes</dd>
          </div>
        </dl>
        <dl>
          <dt>Digest</dt>
          <dd>{item.digest}</dd>
        </dl>
      </section>
    </Dialog>
  )
}

function ArtifactFile({ item, endpoint }: { item: Artifact; endpoint: string }) {
  const request = useContext(API)!
  const path = `${endpoint}/${encodeURIComponent(item.id)}`
  const file = useQuery({
    queryKey: [path, item.digest],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => readArtifact(await request.file(path, signal), item),
  })
  if (file.isPending) return <p role="status">Loading artifact…</p>
  if (file.isError) {
    const error = artifactError(file.error)
    const gone = error instanceof ControlError && [403, 404, 410].includes(error.status)
    return (
      <>
        <ErrorNotice error={error}>Could not open this file.</ErrorNotice>
        {!gone && (
          <button disabled={file.isFetching} onClick={() => file.refetch()}>
            Retry file
          </button>
        )}
      </>
    )
  }
  return <FilePreview data={file.data} item={item} />
}

function FilePreview({ data, item }: { data: ArtifactContent; item: Artifact }) {
  const [url, setUrl] = useState('')
  const [invalid, setInvalid] = useState(false)
  useEffect(() => {
    const resource = URL.createObjectURL(data.file)
    setUrl(resource)
    return () => URL.revokeObjectURL(resource)
  }, [data.file])
  return (
    <>
      <span className="sr-only" role="status">
        Artifact loaded.
      </span>
      {data.text !== undefined ? (
        <pre className="artifact-text" tabIndex={0} aria-label={`${formats[item.kind].name} content`}>
          {data.text}
        </pre>
      ) : (
        url &&
        !invalid && (
          <img
            className="artifact-preview"
            src={url}
            alt={`Screenshot from ${item.node} on ${item.target}`}
            onError={() => setInvalid(true)}
          />
        )
      )}
      {invalid && (
        <p role="alert" className="notice error">
          The screenshot could not be displayed.
        </p>
      )}
      {url && (
        <div>
          <a className="button primary" download={fileName(item)} href={url}>
            Download {item.kind}
          </a>
        </div>
      )}
    </>
  )
}
