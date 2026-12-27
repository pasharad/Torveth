import { useContext, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { API, ControlError } from './control'
import { active, terminal, type Run } from './run-model'

export type LiveStatus = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'ended'

const retryDelays = [1000, 2000, 5000]

// Streams projection snapshots for active runs. The server closes with
// event: end for terminal runs; any failure falls back to polling and retries
// with backoff, resuming from the last event id so no snapshot is skipped.
export function useRunStream(
  path: string,
  state: string | undefined,
  setStatus: Dispatch<SetStateAction<LiveStatus>>,
) {
  const request = useContext(API)!
  const queryClient = useQueryClient()
  const lastId = useRef<string | undefined>(undefined)
  const [reconnects, setReconnects] = useState(0)
  const shouldStream = !!state && active(state)

  useEffect(() => {
    if (!shouldStream) {
      setStatus('idle')
      return
    }
    let stopped = false
    let attempt = 0
    let connections = 0
    let controller: AbortController | undefined
    let timer: number | undefined
    const schedule = () => {
      if (stopped) return
      setStatus('reconnecting')
      const delay = retryDelays[Math.min(attempt, retryDelays.length - 1)]
      attempt += 1
      timer = window.setTimeout(connect, delay)
    }
    async function connect() {
      if (stopped) return
      controller = new AbortController()
      try {
        await request.stream(`${path}/stream`, {
          signal: controller.signal,
          lastEventId: lastId.current,
          onOpen: () => {
            if (stopped) return
            // Any open after a failed attempt or a closed stream is a reconnect:
            // the first snapshot it delivers may have skipped states.
            if (connections > 0 || attempt > 0) setReconnects((count) => count + 1)
            connections += 1
            attempt = 0
            setStatus('live')
          },
          onFrame: (frame) => {
            if (stopped) return
            if (frame.id) lastId.current = frame.id
            if (frame.event === 'run') {
              let snapshot: Run
              try {
                snapshot = JSON.parse(frame.data) as Run
              } catch {
                return
              }
              if (!snapshot || typeof snapshot.state !== 'string') return
              queryClient.setQueryData([path], snapshot)
              if (terminal(snapshot.state)) {
                stopped = true
                controller?.abort()
                setStatus('ended')
              }
            } else if (frame.event === 'end') {
              stopped = true
              controller?.abort()
              setStatus('ended')
              if (!terminal(queryClient.getQueryData<Run>([path])?.state))
                queryClient.invalidateQueries({ queryKey: [path] })
            }
          },
        })
        if (!stopped) schedule()
      } catch (error) {
        if (stopped || controller?.signal.aborted) return
        if (error instanceof ControlError && error.status === 401) return
        schedule()
      }
    }
    setStatus('connecting')
    connect()
    return () => {
      stopped = true
      controller?.abort()
      if (timer !== undefined) window.clearTimeout(timer)
      setStatus('idle')
    }
  }, [path, shouldStream, request, queryClient, setStatus])
  return reconnects
}
