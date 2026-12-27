import { descriptor, nodeLabel, type Step } from './graph'
import {
  date,
  nodeStatus,
  type NodeStatus,
  type Run,
  type StepOutput,
} from './run-model'
import {
  elapsedFor,
  isLegacyRun,
  nodeAgent,
  nodeModel,
  nodeReason,
  tokenLabel,
} from './run-live'
import {
  StepOutputPreview,
  stepOutputFiles,
  useFileDownloads,
  useStepOutputs,
} from './run-outputs'
import { Badge, Dialog, ErrorNotice } from './ui'

export function NodeDrawer({
  path,
  run,
  node,
  now,
  close,
}: {
  path: string
  run: Run
  node: Step
  now: number
  close: () => void
}) {
  const status: NodeStatus | undefined = run.report?.Nodes?.[node.id]
  const steps = useStepOutputs(path, run.state)
  const output: StepOutput | undefined = steps.data?.find((item) => item.node === node.id)
  const { busy, notice, error, download } = useFileDownloads()
  const label = nodeLabel(node)
  const stepType =
    descriptor(node.component)?.step_type || status?.Intelligence?.step_type || '—'
  const agent = nodeAgent(run, node.id, status)
  const model = nodeModel(run, node.id, status)
  const elapsed = elapsedFor(status, now)
  const tokens = tokenLabel(status, isLegacyRun(run))
  const reason = nodeReason(status)
  const failed = status?.State === 'FAILED'
  const files = output ? stepOutputFiles(path, node.id, output) : []
  return (
    <Dialog variant="evidence-drawer" title={label} close={close}>
      <div className="actions between">
        <Badge value={nodeStatus(status?.State)} />
        <button type="button" onClick={close}>
          Close
        </button>
      </div>
      <dl className="facts">
        <div>
          <dt>Node ID</dt>
          <dd>{node.id}</dd>
        </div>
        <div>
          <dt>Component</dt>
          <dd>{node.component || '—'}</dd>
        </div>
        <div>
          <dt>Step type</dt>
          <dd>{stepType}</dd>
        </div>
        <div>
          <dt>Agent</dt>
          <dd>{agent}</dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd>{model}</dd>
        </div>
        <div>
          <dt>Elapsed</dt>
          <dd>{elapsed}</dd>
        </div>
        <div>
          <dt>Tokens</dt>
          <dd>{tokens}</dd>
        </div>
        {status?.ExecutionID && (
          <div>
            <dt>Execution ID</dt>
            <dd>{status.ExecutionID}</dd>
          </div>
        )}
      </dl>
      {reason && (
        <p role={failed ? 'alert' : 'status'} className={`notice ${failed ? 'error' : ''}`}>
          {reason}
        </p>
      )}
      {status?.Summary && !failed && (
        <section className="stack">
          <h3>Summary</h3>
          <p className="node-summary">{status.Summary}</p>
        </section>
      )}
      {status?.Approval && (
        <section className="stack" aria-label="Approval">
          <h3>Approval</h3>
          <p>
            {status.Approval.Test.Method} {status.Approval.Test.Path} on {status.Approval.Test.Target}.
            Expected HTTP {status.Approval.Test.Expected}.
          </p>
          <dl className="facts">
            <div>
              <dt>Decision</dt>
              <dd>
                {status.Approval.Decision === 'approve'
                  ? 'Approved'
                  : status.Approval.Decision === 'reject'
                    ? 'Rejected'
                    : 'Pending'}
              </dd>
            </div>
            {status.Approval.OutputDigest && (
              <div>
                <dt>Output digest</dt>
                <dd className="live-digest">{status.Approval.OutputDigest}</dd>
              </div>
            )}
            {status.Approval.Actor && (
              <div>
                <dt>Actor</dt>
                <dd>{status.Approval.Actor}</dd>
              </div>
            )}
            {status.Approval.DecidedAt && (
              <div>
                <dt>Decided</dt>
                <dd>{date(status.Approval.DecidedAt)}</dd>
              </div>
            )}
          </dl>
          {status.Approval.Reason && <p>Reason: {status.Approval.Reason}</p>}
        </section>
      )}
      <section className="stack" aria-label="Step output">
        <h3>Output</h3>
        {steps.isError && !output ? (
          <>
            <ErrorNotice error={steps.error}>Could not load step outputs.</ErrorNotice>
            <button type="button" onClick={() => steps.refetch()} disabled={steps.isFetching}>
              Retry step outputs
            </button>
          </>
        ) : output || !steps.isPending ? (
          <StepOutputPreview path={path} node={node.id} output={output} />
        ) : (
          <p role="status">Loading step output…</p>
        )}
        {!steps.isError && output && output.available && (
          <div className="actions">
            {files.map((file) => (
              <button
                key={file.key}
                aria-label={`Download ${file.label} for ${node.id}`}
                disabled={!!busy}
                onClick={() => download(file.key, file.target, file.filename)}
              >
                {file.label}
              </button>
            ))}
          </div>
        )}
        {output && (
          <dl className="facts">
            <div>
              <dt>Schema</dt>
              <dd>
                {output.schema} / version {output.schema_version}
              </dd>
            </div>
            <div>
              <dt>Digest</dt>
              <dd className="live-digest">{output.digest}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{output.size_bytes.toLocaleString()} bytes</dd>
            </div>
            <div>
              <dt>Expires</dt>
              <dd>{date(output.expires_at)}</dd>
            </div>
          </dl>
        )}
        {notice && <p role="status">{notice}</p>}
        <ErrorNotice error={error}>Could not download this file.</ErrorNotice>
      </section>
    </Dialog>
  )
}
