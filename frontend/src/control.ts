import { createContext, useContext } from 'react'
import { useMutation, useQuery, type Query } from '@tanstack/react-query'
import { createSseParser, type SseFrame } from './run-live'

export type Identified = { id: string }
export type Workspace = Identified & { name: string; role: 'viewer' | 'editor' | 'owner' | 'admin' }
export type Project = Identified & { name: string; description?: string }
export type Component = Identified & {
  component: string
  version: string
  framework: string
  approved: boolean
  digest: string
  manifest: unknown
  sdk?: boolean
}
export type Scope = { workspace: Workspace; project: Project; base: string; editable: boolean }

export class ControlError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly requestId?: string,
    readonly node?: string,
  ) {
    super(message)
  }
}

type JsonRequest = <T>(
  path: string,
  body?: unknown,
  method?: 'POST' | 'PUT' | 'DELETE',
  key?: string,
  signal?: AbortSignal,
) => Promise<T>

export type StreamOptions = {
  signal: AbortSignal
  lastEventId?: string
  onOpen?: () => void
  onFrame: (frame: SseFrame) => void
}

export type Request = JsonRequest & {
  file: (path: string, signal: AbortSignal) => Promise<Response>
  stream: (path: string, options: StreamOptions) => Promise<void>
}

export function control(token: string, expired: () => void): Request {
  async function send(
    path: string,
    body?: unknown,
    method?: 'POST' | 'PUT' | 'DELETE',
    key?: string,
    signal?: AbortSignal,
  ) {
    const timeout = AbortSignal.timeout(15000)
    const response = await fetch('/v1' + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      redirect: 'error',
      cache: 'no-store',
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(key && { 'Idempotency-Key': key }),
      },
      body: JSON.stringify(body),
    }).catch(() => {
      throw new ControlError('Could not reach Control. Check the local server.', 0)
    })
    if (response.status === 401) expired()
    if (!response.ok) {
      const result = await response.json().catch(() => null)
      throw new ControlError(
        result?.error ?? 'No usable response. Check the local server.',
        response.status,
        result?.request_id ?? response.headers.get('X-Request-ID'),
        result?.node_id,
      )
    }
    return response
  }
  const json: JsonRequest = async (path, body, method, key, signal) => {
    const response = await send(path, body, method, key, signal)
    const result = await response.json().catch(() => null)
    if (!result)
      throw new ControlError(
        'No usable response. Check the local server.',
        response.status,
        response.headers.get('X-Request-ID') ?? undefined,
      )
    return result
  }
  const stream: Request['stream'] = async (path, { signal, lastEventId, onOpen, onFrame }) => {
    // The bearer token must travel in the Authorization header, so the stream
    // uses fetch + ReadableStream rather than EventSource.
    const response = await fetch('/v1' + path, {
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
        ...(lastEventId ? { 'Last-Event-ID': lastEventId } : {}),
      },
    }).catch(() => {
      throw new ControlError('Could not reach Control. Check the local server.', 0)
    })
    if (response.status === 401) expired()
    if (!response.ok) {
      const result = await response.json().catch(() => null)
      throw new ControlError(
        result?.error ?? 'Live updates are unavailable.',
        response.status,
        result?.request_id ?? response.headers.get('X-Request-ID') ?? undefined,
        result?.node_id,
      )
    }
    const type = response.headers.get('Content-Type') ?? ''
    if (!response.body || !type.toLowerCase().includes('text/event-stream'))
      throw new ControlError('Live updates are unavailable.', response.status)
    onOpen?.()
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const parser = createSseParser(onFrame)
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        parser.push(decoder.decode(value, { stream: true }))
      }
      parser.push(decoder.decode())
      parser.flush()
    } finally {
      try {
        reader.releaseLock()
      } catch {
        // The reader is already released when the stream is aborted.
      }
    }
  }
  return Object.assign(json, {
    file: (path: string, signal: AbortSignal) => send(path, undefined, undefined, undefined, signal),
    stream,
  })
}

export const API = createContext<Request | null>(null)
export function useRead<T>(path: string, poll?: (query: Query<T>) => number | false, enabled = true) {
  const request = useContext(API)!
  return useQuery<T>({
    queryKey: [path],
    queryFn: ({ signal }) => request<T>(path, undefined, undefined, undefined, signal),
    refetchInterval: poll,
    enabled,
  })
}

export function useWrite<T>(submit: (request: Request) => Promise<T>, onSuccess: (result: T) => void) {
  const request = useContext(API)!
  return useMutation({ mutationFn: () => submit(request), onSuccess })
}

export const validName = (name: string) =>
  !!name.trim() && new TextEncoder().encode(name.trim()).length <= 128
