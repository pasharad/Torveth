import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { ControlError, useWrite, validName, type Identified } from './control'

export function Badge({ value }: { value: { label: string; tone?: string } }) {
  return <span className={`pill ${value.tone ?? ''}`}>{value.label}</span>
}

export function ErrorNotice({ error, children }: { error: Error | null; children?: ReactNode }) {
  if (!error) return null
  return (
    <div className="notice error" role="alert">
      {children} {error.message}
      {error instanceof ControlError && error.requestId && <small>Request {error.requestId}</small>}
    </div>
  )
}

export function Resource<T>({
  query,
  name,
  children,
}: {
  query: UseQueryResult<T>
  name: string
  children: (data: T) => ReactNode
}) {
  if (query.isPending) return <p role="status">Loading {name}…</p>
  if (query.isError && query.data === undefined)
    return (
      <div className="stack">
        <ErrorNotice error={query.error}>Could not load {name}.</ErrorNotice>
        <button type="button" onClick={() => query.refetch()} disabled={query.isFetching}>
          Retry
        </button>
      </div>
    )
  return (
    <>
      {query.isRefetchError && (
        <ErrorNotice error={query.error}>
          Could not refresh {name}. Showing the last available data.
        </ErrorNotice>
      )}
      <span className="sr-only" role="status">
        Loaded {name}.
      </span>
      {children(query.data!)}
    </>
  )
}

export function Header({ path, title, children }: { path: ReactNode; title: string; children?: ReactNode }) {
  return (
    <header>
      <div className="overline">{path}</div>
      <h1>{title}</h1>
      {children}
    </header>
  )
}

export function Dialog({
  title,
  close,
  busy,
  children,
  variant = '',
}: {
  title: string
  close: () => void
  busy?: boolean
  children: ReactNode
  variant?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      // The browser removes the dialog's top layer and resets focus in the
      // rendering update after the first frame, so focus return waits a frame.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!dialog.open && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
        })
      })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={variant}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="stack">
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  )
}

export function CreateDialog({
  kind,
  path,
  graph,
  workflowTemplates,
  close,
  created,
}: {
  kind: 'workspace' | 'project' | 'workflow'
  path: string
  graph?: unknown
  workflowTemplates?: { label: string; description: string; graph: unknown }[]
  close: () => void
  created: (id: string) => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [template, setTemplate] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const save = useWrite(
    (api) =>
      api<Identified>(path, {
        name: name.trim(),
        graph: workflowTemplates?.[template].graph ?? graph,
        description: description.trim() || undefined,
      }),
    (result) => created(result.id),
  )
  const label = kind[0].toUpperCase() + kind.slice(1) + ' name'
  return (
    <Dialog title={`Create ${kind}`} close={close} busy={save.isPending}>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!validName(name)) {
            setInvalid(true)
            input.current?.focus()
            return
          }
          if (!save.isPending) save.mutate()
        }}
      >
        <label>
          {label} *
          <input
            ref={input}
            value={name}
            required
            maxLength={128}
            readOnly={save.isPending}
            onChange={(e) => {
              setName(e.target.value)
              setInvalid(false)
            }}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'invalid-name' : undefined}
          />
        </label>
        {invalid && (
          <span id="invalid-name" role="alert">
            {name.trim() ? 'Use at most 128 UTF-8 bytes.' : `${label} is required.`}
          </span>
        )}
        {kind === 'project' && (
          <label>
            Description (optional)
            <textarea
              value={description}
              maxLength={500}
              readOnly={save.isPending}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
        )}
        {workflowTemplates && (
          <label>
            Starter workflow
            <select
              value={template}
              onChange={(e) => setTemplate(Number(e.target.value))}
              disabled={save.isPending}
              aria-describedby="workflow-template-description"
            >
              {workflowTemplates.map((option, i) => (
                <option key={option.label} value={i}>
                  {option.label}
                </option>
              ))}
            </select>
            <small id="workflow-template-description">{workflowTemplates[template].description}</small>
          </label>
        )}
        <ErrorNotice error={save.error}>
          Could not confirm creation. Check the list before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={save.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={save.isPending}>
            {save.isPending ? `Creating ${kind}…` : 'Create'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
