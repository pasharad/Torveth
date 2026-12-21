import { useRef, useState } from 'react'
import { type Component, type Identified, useWrite } from './control'
import { downloadJson, importManifest, readManifest, type PluginManifest } from './plugin'
import { Dialog, ErrorNotice } from './ui'

export function PluginMetadata({ manifest }: { manifest: PluginManifest }) {
  return (
    <>
      <dl className="facts plugin-facts">
        <div>
          <dt>Package ID</dt>
          <dd>{manifest.id}</dd>
        </div>
        <div>
          <dt>Language</dt>
          <dd>{manifest.language === 'go' ? 'Go' : 'Python'}</dd>
        </div>
        <div>
          <dt>Entrypoint</dt>
          <dd>{manifest.entrypoint}</dd>
        </div>
        <div>
          <dt>SDK compatibility</dt>
          <dd>{manifest.sdk_compatibility}</dd>
        </div>
        {typeof manifest.build_digest === 'string' && (
          <div>
            <dt>Build digest</dt>
            <dd>{manifest.build_digest}</dd>
          </div>
        )}
        {typeof manifest.input_schema === 'string' && (
          <div>
            <dt>Input schema</dt>
            <dd>{manifest.input_schema}</dd>
          </div>
        )}
        {typeof manifest.output_schema === 'string' && (
          <div>
            <dt>Output schema</dt>
            <dd>{manifest.output_schema}</dd>
          </div>
        )}
      </dl>
      <dl className="plugin-metadata">
        <dt>Declared permissions</dt>
        <dd>
          {manifest.permissions.length ? (
            <ul>
              {manifest.permissions.map((value, i) => (
                <li key={i}>{typeof value === 'string' ? value : JSON.stringify(value)}</li>
              ))}
            </ul>
          ) : (
            'None declared'
          )}
        </dd>
        <dt>Required features</dt>
        <dd>{manifest.required_features.length ? manifest.required_features.join(', ') : 'None declared'}</dd>
      </dl>
    </>
  )
}

export function ImportPlugin({ path, close, done }: { path: string; close: () => void; done: () => void }) {
  const [manifest, setManifest] = useState<PluginManifest>()
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState<Error | null>(null)
  const attempt = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const save = useWrite((api) => api<Identified>(`${path}/import`, { manifest }), done)
  async function load(file?: File) {
    const current = ++attempt.current
    setManifest(undefined)
    setFileError(null)
    save.reset()
    setReading(!!file)
    if (!file) return
    try {
      if (file.size > 1024 * 1024) throw new Error('Choose a manifest file of at most 1 MiB.')
      const next = importManifest(await file.text())
      if (current === attempt.current) setManifest(next)
    } catch (error) {
      if (current === attempt.current)
        setFileError(error instanceof Error ? error : new Error('Could not read the selected file.'))
    } finally {
      if (current === attempt.current) setReading(false)
    }
  }
  return (
    <Dialog title="Import plugin manifest" close={close} busy={save.isPending}>
      <p>
        Import a JSON manifest to register package metadata. An operator installs and configures trusted
        workers separately. Choose a file that contains no secrets.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!save.isPending && manifest && !reading) save.mutate()
          else if (!save.isPending) fileInput.current?.focus()
        }}
      >
        <label>
          Manifest JSON file *
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            required
            disabled={save.isPending}
            onChange={(e) => void load(e.target.files?.[0])}
            aria-invalid={!!fileError}
            aria-describedby={fileError ? 'manifest-file-error' : undefined}
          />
        </label>
        {reading && <p role="status">Reading manifest…</p>}
        {fileError && (
          <div id="manifest-file-error">
            <ErrorNotice error={fileError}>Could not read the manifest.</ErrorNotice>
          </div>
        )}
        {manifest && (
          <section className="stack" aria-label="Manifest preview">
            <h3>{manifest.name}</h3>
            <p>
              {manifest.kind === 'agent' ? 'SDK agent' : 'SDK tool'} / {manifest.version}
            </p>
            <PluginMetadata manifest={manifest} />
          </section>
        )}
        <ErrorNotice error={save.error}>
          Could not confirm import. Refresh the registry before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={save.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={!manifest || reading || save.isPending}>
            {save.isPending ? 'Importing…' : 'Import manifest'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function ExportPlugin({ path, component }: { path: string; component: Component }) {
  const download = useWrite(
    async (api) => {
      const result = await api<{ manifest: unknown }>(`${path}/${component.id}/export`)
      const manifest = readManifest(result?.manifest)
      if (!manifest) throw new Error('Control did not return a usable plugin manifest.')
      return manifest
    },
    (manifest) => downloadJson(manifest, `${manifest.id}-${manifest.version}.json`.replace(/[^\w.-]/g, '_')),
  )
  return (
    <>
      <button
        onClick={() => download.mutate()}
        disabled={download.isPending}
        aria-label={`Export manifest for ${readManifest(component.manifest)?.name ?? component.component}`}
      >
        {download.isPending ? 'Exporting…' : 'Export manifest'}
      </button>
      {download.isPending && <small role="status">Requesting the manifest…</small>}
      {download.isSuccess && <small role="status">Manifest download requested.</small>}
      <ErrorNotice error={download.error}>Could not export the manifest.</ErrorNotice>
    </>
  )
}
