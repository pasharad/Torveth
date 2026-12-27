import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { ControlError, useWrite, validName, type Identified } from './control'
import { blankGraph, type WorkflowTemplate } from './graph'
import { motionEnabled } from './motion'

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

// The dialog unmounts as soon as its action commits. A short-lived inert clone
// plays the reverse transition (140ms) over the page while the real dialog is
// already gone, so pointer events, focus return and announcements are immediate.
function exitDialog(dialog: HTMLDialogElement, rect: DOMRect) {
  if (!motionEnabled() || rect.width === 0 || rect.height === 0) return
  const clone = dialog.cloneNode(true) as HTMLDialogElement
  clone.removeAttribute('open')
  clone.removeAttribute('aria-label')
  clone.setAttribute('aria-hidden', 'true')
  clone.setAttribute('inert', '')
  clone.tabIndex = -1
  clone.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'))
  clone.querySelectorAll('button, a, input, textarea, select').forEach((element) => {
    if (element instanceof HTMLElement) element.tabIndex = -1
  })
  clone.classList.add('dialog-ghost')
  clone.style.position = 'fixed'
  clone.style.left = `${rect.left}px`
  clone.style.top = `${rect.top}px`
  clone.style.width = `${rect.width}px`
  clone.style.height = `${rect.height}px`
  clone.style.margin = '0'
  clone.style.maxHeight = 'none'
  clone.style.pointerEvents = 'none'
  const scrim = document.createElement('div')
  scrim.className = 'dialog-ghost-scrim'
  scrim.setAttribute('aria-hidden', 'true')
  const host = document.createElement('div')
  host.className = 'dialog-ghost-host'
  host.setAttribute('aria-hidden', 'true')
  host.setAttribute('inert', '')
  host.append(scrim, clone)
  document.body.append(host)
  let removed = false
  const cleanup = () => {
    if (removed) return
    removed = true
    host.remove()
  }
  clone.addEventListener('animationend', cleanup, { once: true })
  const computed = window.getComputedStyle(clone)
  const duration = Number.parseFloat(computed.animationDuration)
  const delay = Number.parseFloat(computed.animationDelay)
  window.setTimeout(
    cleanup,
    ((Number.isFinite(duration) ? duration : 0) + (Number.isFinite(delay) ? delay : 0)) * 1000 + 50,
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
  useLayoutEffect(() => {
    const dialog = ref.current!
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      const rect = dialog.getBoundingClientRect()
      const wasOpen = dialog.open
      dialog.close()
      if (wasOpen) {
        queueMicrotask(() => {
          // StrictMode remounts effects on the same dialog element; skip the
          // exit animation when the new setup has already reopened it.
          if (dialog.isConnected && dialog.open) return
          exitDialog(dialog, rect)
        })
      }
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
  templates,
  close,
  created,
}: {
  kind: 'workspace' | 'project' | 'workflow'
  path: string
  graph?: unknown
  templates?: WorkflowTemplate[]
  close: () => void
  created: (id: string) => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [templateId, setTemplateId] = useState(templates?.[0]?.id ?? 'blank')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!templates) return
    if (templateId !== 'blank' && !templates.some((t) => t.id === templateId))
      setTemplateId(templates[0]?.id ?? 'blank')
  }, [templates, templateId])
  const selected = templates?.find((t) => t.id === templateId)
  const save = useWrite(
    (api) =>
      api<Identified>(path, {
        name: name.trim(),
        graph: templates ? (templateId === 'blank' ? blankGraph : (selected?.graph ?? blankGraph)) : graph,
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
        {templates && (
          <label>
            Starter workflow
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              disabled={save.isPending}
              aria-describedby="workflow-template-description"
            >
              {templates.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
              <option value="blank">Blank workflow</option>
            </select>
            <small id="workflow-template-description">
              {templateId === 'blank'
                ? 'Start with an empty canvas and add steps yourself.'
                : selected?.description}
            </small>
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
