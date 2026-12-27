import type { Approval, DecisionAction, NodeStatus, Run, StepOutput } from './run-model'

export type SseFrame = { id?: string; event: string; data: string }

// Incremental Server-Sent Events parser. Frames are separated by a blank line;
// comment lines start with ':' and are ignored. Chunks may split anywhere,
// including between the carriage return and line feed of a CRLF pair.
export function createSseParser(onFrame: (frame: SseFrame) => void) {
  let buffer = ''
  let lastId: string | undefined
  let event = ''
  let data: string[] = []

  function dispatch() {
    if (data.length === 0 && !event) {
      event = ''
      return
    }
    const frame: SseFrame = { event: event || 'message', data: data.join('\n') }
    if (lastId !== undefined) frame.id = lastId
    event = ''
    data = []
    onFrame(frame)
  }

  function line(raw: string) {
    if (raw === '') {
      dispatch()
      return
    }
    if (raw.startsWith(':')) return
    const separator = raw.indexOf(':')
    const field = separator === -1 ? raw : raw.slice(0, separator)
    let value = separator === -1 ? '' : raw.slice(separator + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'id') {
      if (!value.includes('\0')) lastId = value
    } else if (field === 'event') {
      event = value
    } else if (field === 'data') {
      data.push(value)
    }
  }

  function nextLine(): string | undefined {
    for (let i = 0; i < buffer.length; i++) {
      const char = buffer[i]
      if (char === '\n') {
        const result = buffer.slice(0, i)
        buffer = buffer.slice(i + 1)
        return result
      }
      if (char === '\r') {
        if (i === buffer.length - 1) return undefined
        const skip = buffer[i + 1] === '\n' ? 2 : 1
        const result = buffer.slice(0, i)
        buffer = buffer.slice(i + skip)
        return result
      }
    }
    return undefined
  }

  return {
    push(chunk: string) {
      buffer += chunk
      for (let next = nextLine(); next !== undefined; next = nextLine()) line(next)
    },
    flush() {
      if (buffer) {
        line(buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer)
        buffer = ''
      }
      dispatch()
    },
  }
}

export function formatElapsed(ms: number): string {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0
  if (safe < 60_000) {
    const tenths = Math.round(safe / 100)
    if (tenths < 600) return `${(tenths / 10).toFixed(1)}s`
  }
  const totalSeconds = Math.round(safe / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) return `${minutes}m ${String(seconds).padStart(2, '0')}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`
}

export function elapsedFor(status: NodeStatus | undefined, now: number): string {
  const started = status?.StartedAt ? Date.parse(status.StartedAt) : NaN
  if (!Number.isFinite(started)) return 'not recorded'
  const finished = status?.FinishedAt ? Date.parse(status.FinishedAt) : NaN
  if (Number.isFinite(finished)) return formatElapsed(Math.max(0, finished - started))
  if (status && ['RUNNING', 'WAITING_APPROVAL'].includes(status.State))
    return formatElapsed(Math.max(0, now - started))
  return 'not recorded'
}

export function tokenTotal(status: NodeStatus | undefined): number | undefined {
  const intelligence = status?.Intelligence
  if (!intelligence) return undefined
  const input = intelligence.input_tokens
  const output = intelligence.output_tokens
  if (typeof input !== 'number' && typeof output !== 'number') return undefined
  const total = (typeof input === 'number' ? input : 0) + (typeof output === 'number' ? output : 0)
  return Number.isFinite(total) ? total : undefined
}

// V1–V3 runs have no per-node timestamps or token usage, so the card says
// "not recorded" instead of implying a deterministic node used no tokens.
export function isLegacyRun(run: Pick<Run, 'plan' | 'report'> | undefined): boolean {
  if (!run) return false
  if (run.plan?.Interpreter) return run.plan.Interpreter !== 'RunDAGV4'
  const nodes = Object.values(run.report?.Nodes ?? {})
  if (!nodes.length) return false
  return nodes.every((node) => !node.StartedAt && !node.FinishedAt && !node.Intelligence)
}

export function tokenLabel(status: NodeStatus | undefined, legacy: boolean): string {
  const total = tokenTotal(status)
  if (total !== undefined) return total.toLocaleString()
  return legacy ? 'not recorded' : '—'
}

const shortVersion = (version: string) => version.slice(0, 8)

export function nodeAgent(run: Run, node: string, status?: NodeStatus): string {
  const intelligence = status?.Intelligence
  const pin = run.plan.AgentPins?.[node]
  const name = intelligence?.agent || pin?.agent
  if (!name) return '—'
  const version = intelligence?.agent_version || pin?.agent_version
  return version ? `${name} / ${shortVersion(version)}` : name
}

export function nodeModel(run: Run, node: string, status?: NodeStatus): string {
  const intelligence = status?.Intelligence
  const pin = run.plan.AgentPins?.[node]
  const provider = intelligence?.provider || pin?.provider
  const model = intelligence?.model || pin?.model
  if (!model) return 'Deterministic'
  return provider ? `${provider} / ${model}` : model
}

export type DigestCheck = 'legacy' | 'missing' | 'unavailable' | 'mismatch' | 'match'

export function checkApprovalDigest(
  expected: string | undefined,
  output: Pick<StepOutput, 'digest' | 'available'> | undefined,
): DigestCheck {
  if (!expected) return 'legacy'
  if (!output) return 'missing'
  if (!output.available) return 'unavailable'
  return output.digest === expected ? 'match' : 'mismatch'
}

export function planNodeFor(run: Run, gate: string): string | undefined {
  const edges = run.plan.Graph?.edges ?? []
  const plan = edges.find((edge) => edge.to === gate && edge.input === 'plan')
  if (plan) return plan.from
  return edges.find((edge) => edge.to === gate)?.from
}

export function decisionBody(gate: Approval, action: DecisionAction, reason: string) {
  const body: { id: string; action: DecisionAction; reason: string; digest?: string } = {
    id: gate.ID,
    action,
    reason: reason.trim(),
  }
  if (gate.OutputDigest) body.digest = gate.OutputDigest
  return body
}

export function approvalBlockReason(run: Run, approval: Approval): string | undefined {
  if (run.plan.Scenario === 'external' && !run.plan.Execution)
    return 'Execution details are missing. Refresh status before approving this run.'
  if (run.plan.Execution && run.plan.Execution.target !== approval.Test.Target)
    return 'The approval target differs from the pinned execution target. Approval is unavailable.'
  return undefined
}

export function nodeReason(status: NodeStatus | undefined): string | undefined {
  if (!status) return undefined
  switch (status.State) {
    case 'FAILED':
      return status.Summary ? `Failed: ${status.Summary}` : 'Failed. No reason was recorded.'
    case 'SKIPPED':
      return 'Skipped because an upstream step was skipped or rejected.'
    case 'BLOCKED':
      return 'Blocked because the run stopped before this step started.'
    case 'CANCELLED':
      return 'Cancelled before this step finished.'
    case 'PENDING':
      return 'Pending — waiting for upstream steps.'
    case 'RUNNING':
      return 'Running…'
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
    default:
      return undefined
  }
}
