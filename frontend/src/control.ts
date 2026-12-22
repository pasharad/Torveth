import { createContext, useContext } from 'react'
import { useMutation, useQuery, type Query } from '@tanstack/react-query'

export type Identified = { id: string }
export type Workspace = Identified & { name: string; role: 'viewer' | 'editor' | 'owner' }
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

export type Request = JsonRequest & { file: (path: string, signal: AbortSignal) => Promise<Response> }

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
  return Object.assign(json, {
    file: (path: string, signal: AbortSignal) => send(path, undefined, undefined, undefined, signal),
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
