import { ControlError } from './control'

export type Artifact = {
  id: string
  job: string
  node: string
  runner: string
  adapter: string
  mode: string
  target: string
  kind: 'log' | 'report' | 'screenshot'
  media_type: 'text/plain' | 'application/json' | 'image/png'
  digest: string
  size_bytes: number
  created_at: string
  expires_at: string
  available: boolean
}

export const formats = {
  log: { name: 'Log', media: 'text/plain', extension: 'txt' },
  report: { name: 'Report', media: 'application/json', extension: 'json' },
  screenshot: { name: 'Screenshot', media: 'image/png', extension: 'png' },
} as const

export function artifactState(item: Artifact, now = Date.now()) {
  const expires = Date.parse(item.expires_at)
  if (expires <= now) return 'Expired'
  if (!item.available || !Number.isFinite(expires)) return 'Unavailable'
  if (!Object.hasOwn(formats, item.kind) || formats[item.kind].media !== item.media_type)
    return 'Unsupported format'
  return 'Available'
}

export type ArtifactContent = { file: Blob; text?: string }

export async function readArtifact(response: Response, item: Artifact): Promise<ArtifactContent> {
  const requestId = response.headers.get('X-Request-ID') ?? undefined
  const error = (message: string) => new ControlError(message, response.status, requestId)
  const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if (type !== item.media_type || type !== formats[item.kind]?.media)
    throw error('The file type differs from its metadata.')
  const bytes = await response.arrayBuffer().catch(() => {
    throw error('The file transfer was interrupted.')
  })
  if (bytes.byteLength !== item.size_bytes || bytes.byteLength > 524288)
    throw error('Unexpected file size. Refresh the artifact list.')
  const file = new Blob([bytes], { type: item.media_type })
  if (item.kind === 'screenshot') {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10]
    const view = new Uint8Array(bytes)
    if (!signature.every((n, i) => view[i] === n)) throw error('The screenshot is not a PNG image.')
    return { file }
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return { file, text: item.kind === 'report' ? JSON.stringify(JSON.parse(text), null, 2) : text }
  } catch {
    throw error('The file contents do not match the expected format.')
  }
}

export function artifactError(error: Error) {
  if (!(error instanceof ControlError)) return error
  const reasons: Record<number, string> = {
    403: 'You do not have access to this artifact.',
    404: 'Artifact not found.',
    410: 'This artifact expired or was removed.',
  }
  return new ControlError(reasons[error.status] ?? error.message, error.status, error.requestId)
}

export function fileName(item: Artifact) {
  return `torveth-${item.node}-${item.kind}-${item.id}.${formats[item.kind].extension}`.replace(
    /[^\w.-]/g,
    '_',
  )
}
