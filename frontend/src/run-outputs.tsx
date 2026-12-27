import { useContext, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { API, ControlError, useRead, type Request } from './control'
import { terminal, type StepOutput } from './run-model'
import { ErrorNotice } from './ui'

export function useStepOutputs(path: string, runState: string) {
  const complete = terminal(runState)
  const list = useRead<StepOutput[]>(`${path}/steps`, (q) => (complete ? false : q.state.error ? 5000 : 2000))
  const { refetch } = list
  const [wasComplete, setWasComplete] = useState(complete)
  useEffect(() => {
    if (complete && !wasComplete) refetch()
    setWasComplete(complete)
  }, [complete, wasComplete, refetch])
  return list
}

export function useFileDownloads() {
  const request = useContext(API)!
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
  return { busy, notice, error, download }
}

export function stepOutputFiles(path: string, node: string, output: StepOutput) {
  const base = `${path}/steps/${encodeURIComponent(node)}`
  return [
    { key: `${node}:json`, label: 'JSON', target: `${base}/output.json`, filename: `${node}.json` },
    { key: `${node}:md`, label: 'Markdown', target: `${base}/output.md`, filename: `${node}.md` },
    ...(output.csv
      ? [{ key: `${node}:csv`, label: 'CSV', target: `${base}/cases.csv`, filename: `${node}.csv` }]
      : []),
  ]
}

export async function readStepOutput(request: Request, path: string, node: string, signal: AbortSignal) {
  const base = `${path}/steps/${encodeURIComponent(node)}`
  try {
    const response = await request.file(`${base}/output.md`, signal)
    return await response.text()
  } catch (error) {
    if (!(error instanceof ControlError) || ![404, 405].includes(error.status)) throw error
    const response = await request.file(`${base}/output.json`, signal)
    const text = await response.text()
    try {
      return JSON.stringify(JSON.parse(text), null, 2)
    } catch {
      return text
    }
  }
}

export function StepOutputPreview({
  path,
  node,
  output,
}: {
  path: string
  node: string
  output?: StepOutput
}) {
  const request = useContext(API)!
  const available = !!output?.available
  const preview = useQuery({
    queryKey: [`${path}/steps/${node}/preview`, output?.digest],
    gcTime: 0,
    retry: false,
    enabled: available,
    queryFn: ({ signal }) => readStepOutput(request, path, node, signal),
  })
  if (!output) return <p>No step output recorded yet.</p>
  if (!output.available)
    return (
      <p className="notice warning" role="status">
        Expired. Content was removed; provenance is kept.
      </p>
    )
  if (preview.isPending) return <p role="status">Loading output preview…</p>
  if (preview.isError)
    return (
      <div className="stack">
        <ErrorNotice error={preview.error}>Could not load the output preview.</ErrorNotice>
        <button type="button" onClick={() => preview.refetch()} disabled={preview.isFetching}>
          Retry preview
        </button>
      </div>
    )
  return (
    <>
      <span className="sr-only" role="status">
        Output preview loaded.
      </span>
      <pre className="output-preview" tabIndex={0} aria-label={`Output preview for ${node}`}>
        {preview.data}
      </pre>
    </>
  )
}
