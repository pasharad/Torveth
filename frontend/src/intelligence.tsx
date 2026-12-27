import { useId, useState, type ReactNode } from 'react'
import { ControlError, type Identified, type Workspace, useRead, useWrite, validName } from './control'
import type { ModelProfile } from './gateway'
import { date, type Citation } from './run-model'
import { Badge, Dialog, ErrorNotice, Header, Resource } from './ui'
import './intelligence.css'

export type Credential = {
  id: string
  name: string
  kind: 'api-key' | 'bearer'
  fingerprint: string
  revoked: boolean
  created_at: string
}
export type ModelProvider = {
  id: string
  name: string
  kind: 'offline' | 'anthropic' | 'openai'
  base_url: string
  enabled: boolean
  created_at: string
}
export const PROVIDER_KINDS: { value: ModelProvider['kind']; label: string }[] = [
  { value: 'offline', label: 'offline — deterministic, no network calls' },
  { value: 'anthropic', label: 'anthropic — Messages API compatible endpoint' },
  { value: 'openai', label: 'openai — Chat Completions compatible endpoint' },
]
export type KnowledgeSource = { id: string; name: string; kind: string; enabled: boolean; created_at: string }
export type KnowledgeDocument = {
  id: string
  source: string
  title: string
  version: string
  digest: string
  body_chars: number
  chunks: number
  created_at: string
}
export type ToolGrant = { id: string; agent: string; tool: string; enabled: boolean; created_at: string }
export type ModelUsage = {
  profile: string
  run: string
  node: string
  agent: string
  provider: string
  model: string
  input_tokens: number
  output_tokens: number
  created_at: string
}
type KnowledgeQueryResult = { agent: string; citations: Citation[]; count: number }
type ProviderTestResult = { ok: boolean; model: string; latency_ms: number }
type ProviderModelsResult = { models: string[] }

const AGENTS = [
  'knowledge-retriever',
  'test-planner',
  'api-test-generator',
  'failure-analysis',
  'report-agent',
]
const TOOLS = ['knowledge.query', 'model.complete', 'evidence.read']

export default function IntelligenceView({ base, workspace }: { base: string; workspace: Workspace }) {
  const owner = ['owner', 'admin'].includes(workspace.role)
  const editor = owner || workspace.role === 'editor'
  const credentials = useRead<Credential[]>(`${base}/credentials`)
  const providers = useRead<ModelProvider[]>(`${base}/model-providers`)
  const profiles = useRead<ModelProfile[]>(`${base}/model-profiles`)
  const sources = useRead<KnowledgeSource[]>(`${base}/knowledge-sources`)
  const documents = useRead<KnowledgeDocument[]>(`${base}/knowledge-documents`)
  const grants = useRead<ToolGrant[]>(`${base}/tool-grants`)
  const usage = useRead<ModelUsage[]>(`${base}/model-usage`)
  const [notice, setNotice] = useState('')
  const [credentialOpen, setCredentialOpen] = useState(false)
  const [providerOpen, setProviderOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [grantOpen, setGrantOpen] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [documentSource, setDocumentSource] = useState<KnowledgeSource>()
  const [testProvider, setTestProvider] = useState<ModelProvider>()
  const [deleteProvider, setDeleteProvider] = useState<ModelProvider>()
  const [toggle, setToggle] = useState<{
    title: string
    body: ReactNode
    action: string
    path: string
    payload: unknown
  }>()
  const refreshAll = () => {
    credentials.refetch()
    providers.refetch()
    profiles.refetch()
    sources.refetch()
    documents.refetch()
    grants.refetch()
    usage.refetch()
  }
  function done(message: string) {
    setNotice(message)
    setCredentialOpen(false)
    setProviderOpen(false)
    setProfileOpen(false)
    setSourceOpen(false)
    setGrantOpen(false)
    setSeeding(false)
    setDocumentSource(undefined)
    setTestProvider(undefined)
    setDeleteProvider(undefined)
    setToggle(undefined)
    refreshAll()
  }
  return (
    <>
      <Header path={workspace.name} title="Intelligence">
        <p>
          Agent intelligence for this workspace: write-only credentials, model providers and profiles, a
          versioned knowledge base, and per-agent tool grants. The offline provider runs deterministically
          with no network calls; anthropic/openai providers call the endpoint you configure, server-side,
          with the profile's credential. Secrets are never shown by Studio — only SHA-256 fingerprints.
        </p>
        <div className="actions">
          <button onClick={refreshAll}>Refresh</button>
        </div>
      </Header>
      {notice && (
        <p className="notice wrap" role="status">
          {notice}
        </p>
      )}

      <section className="panel stack" aria-label="Credentials">
        <div className="actions between">
          <h3>Credentials</h3>
          {owner && (
            <button className="primary" onClick={() => setCredentialOpen(true)}>
              New credential
            </button>
          )}
        </div>
        <p>
          Write-only API secrets. Creation returns only a fingerprint; revoking blocks new runs pinning a
          profile that uses the credential.
        </p>
        <Resource query={credentials} name="credentials">
          {(items) =>
            items.length ? (
              items.map((c) => (
                <div className="intel-row stack" key={c.id}>
                  <div className="actions between">
                    <strong>{c.name}</strong>
                    <Badge
                      value={
                        c.revoked ? { label: 'Revoked', tone: 'error' } : { label: 'Active', tone: 'success' }
                      }
                    />
                  </div>
                  <dl className="intel-facts">
                    <div>
                      <dt>Kind</dt>
                      <dd>{c.kind}</dd>
                    </div>
                    <div>
                      <dt>Created</dt>
                      <dd>{date(c.created_at)}</dd>
                    </div>
                    <div className="span2">
                      <dt>Fingerprint</dt>
                      <dd className="fingerprint">{c.fingerprint}</dd>
                    </div>
                  </dl>
                  {owner && (
                    <div className="actions">
                      <button
                        onClick={() =>
                          setToggle({
                            title: c.revoked ? 'Restore credential' : 'Revoke credential',
                            body: (
                              <>
                                <strong>{c.name}</strong>{' '}
                                {c.revoked
                                  ? 'will be usable by new runs again.'
                                  : 'will block new runs that pin a profile using it. Existing runs keep their pinned reference.'}
                              </>
                            ),
                            action: c.revoked ? 'Restore' : 'Revoke',
                            path: `${base}/credentials/${c.id}`,
                            payload: { revoked: !c.revoked },
                          })
                        }
                      >
                        {c.revoked ? 'Restore' : 'Revoke'} credential
                      </button>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p>
                {owner
                  ? 'No credentials yet. Create one to pin to a model profile.'
                  : 'No credentials in this workspace.'}
              </p>
            )
          }
        </Resource>
      </section>

      <section className="panel stack" aria-label="Model providers">
        <div className="actions between">
          <h3>Model providers</h3>
          {owner && (
            <button className="primary" onClick={() => setProviderOpen(true)}>
              New provider
            </button>
          )}
        </div>
        <p>
          Offline providers are deterministic and make no network calls. Anthropic/OpenAI-compatible
          providers call the configured base URL from the control plane when a run pins a profile that uses
          them — prompts (target, path, recorded results, cited excerpts) leave this machine for that
          endpoint.
        </p>
        <Resource query={providers} name="model providers">
          {(items) =>
            items.length ? (
              items.map((p) => (
                <div className="intel-row stack" key={p.id}>
                  <div className="actions between">
                    <strong>{p.name}</strong>
                    <Badge
                      value={p.enabled ? { label: 'Enabled', tone: 'success' } : { label: 'Disabled' }}
                    />
                  </div>
                  <dl className="intel-facts">
                    <div>
                      <dt>Kind</dt>
                      <dd>{p.kind}</dd>
                    </div>
                    {p.base_url && (
                      <div>
                        <dt>Base URL</dt>
                        <dd>{p.base_url}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Created</dt>
                      <dd>{date(p.created_at)}</dd>
                    </div>
                  </dl>
                  {owner && (
                    <div className="actions">
                      <button
                        onClick={() =>
                          setToggle({
                            title: p.enabled ? 'Disable provider' : 'Enable provider',
                            body: (
                              <>
                                <strong>{p.name}</strong> ({p.kind}){' '}
                                {p.enabled ? 'will no longer serve new runs.' : 'will serve new runs again.'}
                              </>
                            ),
                            action: p.enabled ? 'Disable' : 'Enable',
                            path: `${base}/model-providers/${p.id}`,
                            payload: { enabled: !p.enabled },
                          })
                        }
                      >
                        {p.enabled ? 'Disable' : 'Enable'} provider
                      </button>
                      <button onClick={() => setTestProvider(p)}>Test connection</button>
                      <button onClick={() => setDeleteProvider(p)}>Delete provider</button>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p>
                {owner
                  ? 'No model providers yet. Create a provider — offline for deterministic local runs, or an anthropic/openai-compatible endpoint — to add profiles.'
                  : 'No model providers in this workspace.'}
              </p>
            )
          }
        </Resource>
      </section>

      <section className="panel stack" aria-label="Model profiles">
        <div className="actions between">
          <h3>Model profiles</h3>
          {owner && (
            <button className="primary" onClick={() => setProfileOpen(true)}>
              New profile
            </button>
          )}
        </div>
        <p>
          A profile pins provider, model, an optional credential, and a token budget. Runs may pin a profile;
          usage is charged once per agent call.
        </p>
        <Resource query={profiles} name="model profiles">
          {(items) =>
            items.length ? (
              items.map((p) => {
                const pct = p.token_budget > 0 ? Math.min(100, (p.used_tokens / p.token_budget) * 100) : 0
                return (
                  <div className="intel-row stack" key={p.id}>
                    <div className="actions between">
                      <strong>{p.name}</strong>
                      <Badge
                        value={p.enabled ? { label: 'Enabled', tone: 'success' } : { label: 'Disabled' }}
                      />
                    </div>
                    <dl className="intel-facts">
                      <div>
                        <dt>Provider</dt>
                        <dd>{p.provider}</dd>
                      </div>
                      <div>
                        <dt>Model</dt>
                        <dd>{p.model}</dd>
                      </div>
                      <div>
                        <dt>Credential</dt>
                        <dd>{p.credential ?? 'None'}</dd>
                      </div>
                      <div>
                        <dt>Token budget</dt>
                        <dd>
                          {p.used_tokens.toLocaleString()} / {p.token_budget.toLocaleString()} used
                        </dd>
                      </div>
                    </dl>
                    <div className={pct >= 100 ? 'budget-bar over' : 'budget-bar'} aria-hidden="true">
                      <span style={{ width: `${pct}%` }} />
                    </div>
                    {owner && (
                      <div className="actions">
                        <button
                          onClick={() =>
                            setToggle({
                              title: p.enabled ? 'Disable profile' : 'Enable profile',
                              body: (
                                <>
                                  <strong>{p.name}</strong> ({p.provider} / {p.model}){' '}
                                  {p.enabled
                                    ? 'can no longer be pinned to new runs.'
                                    : 'can be pinned to new runs again.'}
                                </>
                              ),
                              action: p.enabled ? 'Disable' : 'Enable',
                              path: `${base}/model-profiles/${p.id}`,
                              payload: { enabled: !p.enabled },
                            })
                          }
                        >
                          {p.enabled ? 'Disable' : 'Enable'} profile
                        </button>
                      </div>
                    )}
                  </div>
                )
              })
            ) : (
              <p>
                {owner
                  ? 'No model profiles yet. Create one from an enabled provider.'
                  : 'No model profiles in this workspace.'}
              </p>
            )
          }
        </Resource>
      </section>

      <section className="panel stack" aria-label="Knowledge base">
        <div className="actions between">
          <h3>Knowledge base</h3>
          {owner && (
            <button className="primary" onClick={() => setSourceOpen(true)}>
              New source
            </button>
          )}
        </div>
        <p>
          Sources hold versioned documents, chunked for keyword retrieval. Citations carry source, document,
          chunk digest, and excerpt.
        </p>
        <Resource query={sources} name="knowledge sources">
          {(items) =>
            items.length ? (
              items.map((s) => (
                <div className="intel-row stack" key={s.id}>
                  <div className="actions between">
                    <strong>{s.name}</strong>
                    <Badge
                      value={s.enabled ? { label: 'Enabled', tone: 'success' } : { label: 'Disabled' }}
                    />
                  </div>
                  <dl className="intel-facts">
                    <div>
                      <dt>Kind</dt>
                      <dd>{s.kind}</dd>
                    </div>
                    <div>
                      <dt>Created</dt>
                      <dd>{date(s.created_at)}</dd>
                    </div>
                  </dl>
                  <div className="actions">
                    {editor && <button onClick={() => setDocumentSource(s)}>Add document</button>}
                    {owner && (
                      <button
                        onClick={() =>
                          setToggle({
                            title: s.enabled ? 'Disable source' : 'Enable source',
                            body: (
                              <>
                                <strong>{s.name}</strong>{' '}
                                {s.enabled
                                  ? 'will be excluded from retrieval.'
                                  : 'will be included in retrieval again.'}
                              </>
                            ),
                            action: s.enabled ? 'Disable' : 'Enable',
                            path: `${base}/knowledge-sources/${s.id}`,
                            payload: { enabled: !s.enabled },
                          })
                        }
                      >
                        {s.enabled ? 'Disable' : 'Enable'} source
                      </button>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p>
                {owner
                  ? 'No knowledge sources yet. Create one, then add documents.'
                  : 'No knowledge sources in this workspace.'}
              </p>
            )
          }
        </Resource>
        <h4>Documents</h4>
        <Resource query={documents} name="knowledge documents">
          {(items) =>
            items.length ? (
              items.map((d) => (
                <div className="intel-row stack" key={d.id}>
                  <div className="actions between">
                    <strong>{d.title}</strong>
                    <Badge value={{ label: d.version }} />
                  </div>
                  <dl className="intel-facts">
                    <div>
                      <dt>Source</dt>
                      <dd className="wrap">{d.source}</dd>
                    </div>
                    <div>
                      <dt>Size</dt>
                      <dd>
                        {d.body_chars.toLocaleString()} chars / {d.chunks} chunks
                      </dd>
                    </div>
                    <div className="span2">
                      <dt>Digest</dt>
                      <dd className="fingerprint">{d.digest}</dd>
                    </div>
                    <div>
                      <dt>Created</dt>
                      <dd>{date(d.created_at)}</dd>
                    </div>
                  </dl>
                </div>
              ))
            ) : (
              <p>No documents yet.</p>
            )
          }
        </Resource>
        {editor ? (
          <KnowledgeQuery base={base} />
        ) : (
          <p>Editors and owners can run a grant-checked knowledge query.</p>
        )}
      </section>

      <section className="panel stack" aria-label="Tool grants">
        <div className="actions between">
          <h3>Tool grants</h3>
          {owner && (
            <div className="actions">
              <button onClick={() => setSeeding(true)}>Seed default grants</button>
              <button className="primary" onClick={() => setGrantOpen(true)}>
                New grant
              </button>
            </div>
          )}
        </div>
        <p>
          Per-agent grants gate <code>knowledge.query</code>, <code>model.complete</code>, and{' '}
          <code>evidence.read</code>. Every agent activity re-checks its grants.
        </p>
        <Resource query={grants} name="tool grants">
          {(items) =>
            items.length ? (
              items.map((g) => (
                <div className="intel-row" key={g.id}>
                  <div className="actions between">
                    <span>
                      <strong>{g.agent}</strong> / {g.tool}
                    </span>
                    <Badge
                      value={g.enabled ? { label: 'Enabled', tone: 'success' } : { label: 'Disabled' }}
                    />
                  </div>
                  {owner && (
                    <div className="actions" style={{ marginTop: 'var(--space-3)' }}>
                      <button
                        onClick={() =>
                          setToggle({
                            title: g.enabled ? 'Disable grant' : 'Enable grant',
                            body: (
                              <>
                                <strong>
                                  {g.agent} / {g.tool}
                                </strong>{' '}
                                {g.enabled ? 'will be denied at runtime.' : 'will be allowed at runtime.'}
                              </>
                            ),
                            action: g.enabled ? 'Disable' : 'Enable',
                            path: `${base}/tool-grants/${g.id}`,
                            payload: { enabled: !g.enabled },
                          })
                        }
                      >
                        {g.enabled ? 'Disable' : 'Enable'} grant
                      </button>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p>
                {owner
                  ? 'No tool grants yet. Seed the defaults or add one manually.'
                  : 'No tool grants in this workspace.'}
              </p>
            )
          }
        </Resource>
      </section>

      <section className="panel stack" aria-label="Model usage">
        <h3>Recent model usage</h3>
        <p>
          Token estimates (runes/4) charged once per agent call, newest first. Suitable for budgeting, not
          billing.
        </p>
        <Resource query={usage} name="model usage">
          {(items) =>
            items.length ? (
              items.map((u, i) => (
                <div className="intel-row stack" key={`${u.profile}-${u.run}-${u.node}-${u.agent}-${i}`}>
                  <div className="actions between">
                    <strong>{u.agent}</strong>
                    <small>{date(u.created_at)}</small>
                  </div>
                  <dl className="intel-facts">
                    <div>
                      <dt>Provider / model</dt>
                      <dd>
                        {u.provider} / {u.model}
                      </dd>
                    </div>
                    <div>
                      <dt>Tokens (in / out)</dt>
                      <dd>
                        {u.input_tokens.toLocaleString()} / {u.output_tokens.toLocaleString()}
                      </dd>
                    </div>
                    <div>
                      <dt>Node</dt>
                      <dd className="wrap">{u.node}</dd>
                    </div>
                    <div>
                      <dt>Run</dt>
                      <dd className="wrap">{u.run}</dd>
                    </div>
                  </dl>
                </div>
              ))
            ) : (
              <p>No model usage recorded yet. Runs pinned to a profile will appear here.</p>
            )
          }
        </Resource>
      </section>

      {credentialOpen && (
        <CreateCredential
          base={base}
          close={() => setCredentialOpen(false)}
          done={(fp) => done(`Credential created. Fingerprint: ${fp}`)}
        />
      )}
      {providerOpen && (
        <CreateProvider
          base={base}
          close={() => setProviderOpen(false)}
          done={() => done('Model provider created.')}
        />
      )}
      {profileOpen && (
        <CreateProfile
          base={base}
          providers={providers.data ?? []}
          credentials={credentials.data ?? []}
          close={() => setProfileOpen(false)}
          done={() => done('Model profile created.')}
        />
      )}
      {sourceOpen && (
        <CreateSource
          base={base}
          close={() => setSourceOpen(false)}
          done={() => done('Knowledge source created.')}
        />
      )}
      {grantOpen && (
        <CreateGrant base={base} close={() => setGrantOpen(false)} done={() => done('Tool grant created.')} />
      )}
      {seeding && (
        <SeedDefaults
          base={base}
          close={() => setSeeding(false)}
          done={(created) => done(`Default grants seeded (${created} created).`)}
        />
      )}
      {documentSource && (
        <AddDocument
          base={base}
          source={documentSource}
          close={() => setDocumentSource(undefined)}
          done={() => done(`Document added to ${documentSource.name}.`)}
        />
      )}
      {testProvider && (
        <TestProviderDialog
          base={base}
          provider={testProvider}
          credentials={credentials.data ?? []}
          close={() => setTestProvider(undefined)}
          done={(message) => done(message)}
        />
      )}
      {deleteProvider && (
        <DeleteProviderDialog
          base={base}
          provider={deleteProvider}
          close={() => setDeleteProvider(undefined)}
          done={() => done(`Provider ${deleteProvider.name} deleted.`)}
        />
      )}
      {toggle && (
        <ToggleDialog
          title={toggle.title}
          action={toggle.action}
          path={toggle.path}
          payload={toggle.payload}
          close={() => setToggle(undefined)}
          done={() => done(`${toggle.action} confirmed.`)}
        >
          <p>{toggle.body}</p>
        </ToggleDialog>
      )}
    </>
  )
}

function Citations({ items }: { items: Citation[] }) {
  if (!items.length) return <p>No citations returned.</p>
  return (
    <div className="stack">
      {items.map((c, i) => (
        <div className="citation" key={`${c.document}-${c.chunk}-${i}`}>
          <strong>{c.title}</strong> <span>v{c.version}</span> / chunk {c.chunk}
          <p>{c.excerpt}</p>
          <small className="wrap">
            Source {c.source} / Document {c.document} / <span className="fingerprint">{c.digest}</span>
          </small>
        </div>
      ))}
    </div>
  )
}

function KnowledgeQuery({ base }: { base: string }) {
  const [agent, setAgent] = useState('test-planner')
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<KnowledgeQueryResult>()
  const ask = useWrite(
    (api) => api<KnowledgeQueryResult>(`${base}/knowledge/query`, { agent, query: query.trim() }),
    (r) => setResult(r),
  )
  const forbidden = ask.error instanceof ControlError && ask.error.status === 403
  return (
    <div className="stack">
      <h4>Query knowledge</h4>
      <p>
        Runs the same grant-checked retrieval agents use. A missing <code>knowledge.query</code> grant is
        denied.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ask.isPending && query.trim()) ask.mutate()
        }}
      >
        <label>
          Agent
          <select value={agent} disabled={ask.isPending} onChange={(e) => setAgent(e.target.value)}>
            {AGENTS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label>
          Query *
          <input
            value={query}
            required
            maxLength={512}
            disabled={ask.isPending}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. checkout health check expected status"
          />
        </label>
        <div className="actions">
          <button className="primary" disabled={ask.isPending || !query.trim()}>
            {ask.isPending ? 'Querying…' : 'Query knowledge'}
          </button>
        </div>
      </form>
      <ErrorNotice error={ask.error}>
        {forbidden
          ? `Agent ${agent} has no enabled knowledge.query grant. An owner can add one below.`
          : 'Could not run the query.'}
      </ErrorNotice>
      {result && (
        <div className="stack" role="status">
          <p>
            {result.count} citation{result.count === 1 ? '' : 's'} for {result.agent}
          </p>
          <Citations items={result.citations} />
        </div>
      )}
    </div>
  )
}

function ToggleDialog({
  title,
  action,
  path,
  payload,
  close,
  done,
  children,
}: {
  title: string
  action: string
  path: string
  payload: unknown
  close: () => void
  done: () => void
  children: ReactNode
}) {
  const save = useWrite((api) => api(path, payload, 'PUT'), done)
  return (
    <Dialog title={title} close={close} busy={save.isPending}>
      {children}
      <ErrorNotice error={save.error}>
        Could not confirm the change. Refresh the list before retrying.
      </ErrorNotice>
      <div className="actions between">
        <button onClick={close} disabled={save.isPending}>
          Cancel
        </button>
        <button className="primary" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? 'Updating…' : action}
        </button>
      </div>
    </Dialog>
  )
}

function TestProviderDialog({
  base,
  provider,
  credentials,
  close,
  done,
}: {
  base: string
  provider: ModelProvider
  credentials: Credential[]
  close: () => void
  done: (message: string) => void
}) {
  const usableCredentials = credentials.filter((c) => !c.revoked)
  const [credential, setCredential] = useState(usableCredentials[0]?.id ?? '')
  const [model, setModel] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [fetched, setFetched] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const listId = useId().replace(/:/g, '')
  const modelOk = validName(model)
  const fetchModels = useWrite(
    (api) =>
      api<ProviderModelsResult>(`${base}/model-providers/${provider.id}/models`, { credential }),
    (r) => {
      setModels(r.models)
      setFetched(true)
    },
  )
  const test = useWrite(
    (api) =>
      api<ProviderTestResult>(`${base}/model-providers/${provider.id}/test`, {
        credential,
        model: model.trim(),
      }),
    (r) => done(`Connected in ${r.latency_ms} ms — ${provider.name} (${r.model}).`),
  )
  const busy = test.isPending || fetchModels.isPending
  return (
    <Dialog title="Test connection" close={close} busy={busy}>
      <p>
        <strong>{provider.name}</strong> ({provider.kind}) — sends a minimal completion using the selected
        credential and reports the latency. Studio only sends the credential ID; the secret stays
        server-side.
      </p>
      {provider.kind === 'offline' && (
        <p>Offline providers have no remote connection to test; the server will explain if you try.</p>
      )}
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const ok = !!credential && modelOk
          setInvalid(!ok)
          if (ok && !busy) test.mutate()
        }}
      >
        <label>
          Credential *
          <select
            value={credential}
            required
            disabled={busy || !usableCredentials.length}
            onChange={(e) => {
              setCredential(e.target.value)
              setModels([])
              setFetched(false)
            }}
            aria-invalid={invalid && !credential}
          >
            <option value="">Select a credential</option>
            {usableCredentials.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} / {c.kind}
              </option>
            ))}
          </select>
          {!usableCredentials.length && (
            <small role="alert">
              No active credential yet. Create a credential above first, then test this provider with it.
            </small>
          )}
        </label>
        <label>
          Model *
          <input
            value={model}
            required
            maxLength={128}
            autoComplete="off"
            list={listId}
            readOnly={busy}
            onChange={(e) => {
              setModel(e.target.value)
              setInvalid(false)
            }}
            aria-invalid={invalid && !modelOk}
            placeholder="e.g. claude-sonnet-5-5 — pick from fetched models or type one"
          />
          <datalist id={listId}>
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </label>
        {invalid && <p role="alert">A credential and a model ID (up to 128 characters) are required.</p>}
        {fetched && (
          <p role="status">
            Fetched {models.length} model{models.length === 1 ? '' : 's'} for {provider.name}. Pick one from
            the suggestions or type a model ID manually.
          </p>
        )}
        <ErrorNotice error={fetchModels.error}>Could not fetch models.</ErrorNotice>
        <ErrorNotice error={test.error}>Could not test the connection.</ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <div className="actions">
            <button
              type="button"
              disabled={busy || !credential}
              onClick={() => {
                setFetched(false)
                fetchModels.mutate()
              }}
            >
              {fetchModels.isPending ? 'Fetching models…' : 'Fetch models'}
            </button>
            <button className="primary" disabled={busy || !credential || !modelOk || !usableCredentials.length}>
              {test.isPending ? 'Testing…' : 'Test connection'}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  )
}

function DeleteProviderDialog({
  base,
  provider,
  close,
  done,
}: {
  base: string
  provider: ModelProvider
  close: () => void
  done: () => void
}) {
  const remove = useWrite(
    (api) => api<{ deleted: boolean }>(`${base}/model-providers/${provider.id}`, undefined, 'DELETE'),
    done,
  )
  return (
    <Dialog title="Delete provider" close={close} busy={remove.isPending}>
      <p>
        <strong>{provider.name}</strong> ({provider.kind}) will be permanently deleted. Model profiles that
        reference it must be deleted first — the server will tell you if any remain.
      </p>
      <ErrorNotice error={remove.error}>Could not delete the provider.</ErrorNotice>
      <div className="actions between">
        <button onClick={close} disabled={remove.isPending}>
          Cancel
        </button>
        <button className="primary" disabled={remove.isPending} onClick={() => remove.mutate()}>
          {remove.isPending ? 'Deleting…' : 'Delete provider'}
        </button>
      </div>
    </Dialog>
  )
}

function NameField({
  label,
  value,
  set,
  invalid,
  readOnly,
}: {
  label: string
  value: string
  set: (v: string) => void
  invalid: boolean
  readOnly?: boolean
}) {
  return (
    <label>
      {label} *
      <input
        value={value}
        required
        maxLength={128}
        autoComplete="off"
        readOnly={readOnly}
        onChange={(e) => set(e.target.value)}
        aria-invalid={invalid}
      />
      {invalid && (
        <small role="alert">{value.trim() ? 'Use at most 128 UTF-8 bytes.' : `${label} is required.`}</small>
      )}
    </label>
  )
}

function CreateCredential({
  base,
  close,
  done,
}: {
  base: string
  close: () => void
  done: (fingerprint: string) => void
}) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'api-key' | 'bearer'>('api-key')
  const [secret, setSecret] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [secretInvalid, setSecretInvalid] = useState(false)
  const create = useWrite(
    (api) =>
      api<{ id: string; fingerprint: string }>(`${base}/credentials`, { name: name.trim(), kind, secret }),
    (r) => done(r.fingerprint),
  )
  return (
    <Dialog title="New credential" close={close} busy={create.isPending}>
      <p>
        The secret is write-only: Studio submits it once and never shows it again. Only its SHA-256
        fingerprint is returned and listed.
      </p>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const nameOk = validName(name)
          const secretOk = secret.length >= 1 && secret.length <= 512
          setInvalid(!nameOk)
          setSecretInvalid(!secretOk)
          if (nameOk && secretOk && !create.isPending) create.mutate()
        }}
      >
        <NameField
          label="Credential name"
          value={name}
          set={setName}
          invalid={invalid}
          readOnly={create.isPending}
        />
        <label>
          Kind
          <select
            value={kind}
            disabled={create.isPending}
            onChange={(e) => setKind(e.target.value as 'api-key' | 'bearer')}
          >
            <option value="api-key">api-key</option>
            <option value="bearer">bearer</option>
          </select>
        </label>
        <label>
          Secret *
          <input
            type="password"
            value={secret}
            required
            maxLength={512}
            autoComplete="new-password"
            readOnly={create.isPending}
            onChange={(e) => {
              setSecret(e.target.value)
              setSecretInvalid(false)
            }}
            aria-invalid={secretInvalid}
          />
          {secretInvalid && <small role="alert">Enter a secret of 1 to 512 characters.</small>}
        </label>
        <ErrorNotice error={create.error}>
          Could not confirm creation. Check the credential list before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={create.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create credential'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function CreateProvider({ base, close, done }: { base: string; close: () => void; done: () => void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<ModelProvider['kind']>('offline')
  const [baseURL, setBaseURL] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [urlInvalid, setUrlInvalid] = useState(false)
  const remote = kind !== 'offline'
  const create = useWrite(
    (api) =>
      api<Identified>(`${base}/model-providers`, {
        name: name.trim(),
        kind,
        base_url: remote ? baseURL.trim() : '',
      }),
    done,
  )
  return (
    <Dialog title="New model provider" close={close} busy={create.isPending}>
      <p>
        Offline providers are deterministic and stay on this machine. Anthropic/OpenAI-compatible providers
        call your endpoint from the control plane; attach the API key later by creating a credential and
        pinning it on a model profile.
      </p>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const nameOk = validName(name)
          const urlOk = !remote || /^https:\/\//.test(baseURL.trim()) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(baseURL.trim())
          setInvalid(!nameOk)
          setUrlInvalid(!urlOk)
          if (nameOk && urlOk && !create.isPending) create.mutate()
        }}
      >
        <NameField
          label="Provider name"
          value={name}
          set={(v) => {
            setName(v)
            setInvalid(false)
          }}
          invalid={invalid}
          readOnly={create.isPending}
        />
        <label>
          Kind *
          <select
            value={kind}
            disabled={create.isPending}
            onChange={(e) => setKind(e.target.value as ModelProvider['kind'])}
          >
            {PROVIDER_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        {remote && (
          <label>
            Base URL *
            <input
              value={baseURL}
              required
              maxLength={512}
              autoComplete="off"
              readOnly={create.isPending}
              onChange={(e) => {
                setBaseURL(e.target.value)
                setUrlInvalid(false)
              }}
              aria-invalid={urlInvalid}
              aria-describedby={urlInvalid ? 'provider-url-error' : 'provider-url-hint'}
              placeholder="https://ai.snapp.tech/anthropic"
            />
            <small id={urlInvalid ? 'provider-url-error' : 'provider-url-hint'} role={urlInvalid ? 'alert' : undefined}>
              {urlInvalid
                ? 'Enter an https URL (http is allowed only for loopback), without credentials or query.'
                : 'HTTPS endpoint root, e.g. https://ai.snapp.tech/anthropic — the control plane appends /v1/messages or /v1/chat/completions.'}
            </small>
          </label>
        )}
        <ErrorNotice error={create.error}>
          Could not confirm creation. Check the provider list before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={create.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create provider'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function CreateProfile({
  base,
  providers,
  credentials,
  close,
  done,
}: {
  base: string
  providers: ModelProvider[]
  credentials: Credential[]
  close: () => void
  done: () => void
}) {
  const enabledProviders = providers.filter((p) => p.enabled)
  const usableCredentials = credentials.filter((c) => !c.revoked)
  const [name, setName] = useState('')
  const [provider, setProvider] = useState('')
  const [model, setModel] = useState('')
  const [credential, setCredential] = useState('')
  const [budget, setBudget] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [budgetInvalid, setBudgetInvalid] = useState(false)
  const budgetValue = budget.trim() === '' ? 0 : Number(budget)
  const selectedProvider = enabledProviders.find((p) => p.id === provider)
  const remoteSelected = !!selectedProvider && selectedProvider.kind !== 'offline'
  const budgetOk =
    budget.trim() === '' || (Number.isInteger(budgetValue) && budgetValue >= 1 && budgetValue <= 100000000)
  const create = useWrite(
    (api) =>
      api<Identified>(`${base}/model-profiles`, {
        name: name.trim(),
        provider,
        model: model.trim(),
        credential: credential || null,
        token_budget: budgetValue || 0,
      }),
    done,
  )
  return (
    <Dialog title="New model profile" close={close} busy={create.isPending}>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const nameOk = validName(name) && validName(model) && !!provider && (!remoteSelected || !!credential)
          setInvalid(!nameOk)
          setBudgetInvalid(!budgetOk)
          if (nameOk && budgetOk && !create.isPending) create.mutate()
        }}
      >
        <NameField
          label="Profile name"
          value={name}
          set={setName}
          invalid={invalid}
          readOnly={create.isPending}
        />
        <label>
          Provider *
          <select
            value={provider}
            required
            disabled={create.isPending}
            onChange={(e) => setProvider(e.target.value)}
          >
            <option value="">Select an enabled provider</option>
            {enabledProviders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} / {p.kind}
              </option>
            ))}
          </select>
          {!enabledProviders.length && (
            <small>No enabled providers. Create and enable a provider first.</small>
          )}
        </label>
        <label>
          Model *
          <input
            value={model}
            required
            maxLength={128}
            autoComplete="off"
            readOnly={create.isPending}
            onChange={(e) => setModel(e.target.value)}
            aria-invalid={invalid && !model.trim()}
            placeholder="e.g. aion/auto, zai/glm-5.3, offline-deterministic-v1"
          />
        </label>
        <label>
          Credential {remoteSelected ? '* (required for remote providers)' : '(optional)'}
          <select
            value={credential}
            disabled={create.isPending}
            onChange={(e) => setCredential(e.target.value)}
            aria-invalid={remoteSelected && !credential}
          >
            <option value="">No credential</option>
            {usableCredentials.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} / {c.kind}
              </option>
            ))}
          </select>
          {remoteSelected && !credential && (
            <small role="alert">
              This provider calls a remote endpoint — create a credential above first, then pin it here. The
              secret stays server-side; Studio only ever shows its fingerprint.
            </small>
          )}
        </label>
        <label>
          Token budget (optional, default 100000)
          <input
            type="number"
            min={1}
            max={100000000}
            value={budget}
            disabled={create.isPending}
            onChange={(e) => {
              setBudget(e.target.value)
              setBudgetInvalid(false)
            }}
            aria-invalid={budgetInvalid}
            placeholder="100000"
          />
          {budgetInvalid && (
            <small role="alert">Enter an integer between 1 and 100000000, or leave it blank.</small>
          )}
        </label>
        {invalid && (
          <p role="alert">
            Profile name, model, and provider are required
            {remoteSelected ? ', and a credential is required for remote providers' : ''}.
          </p>
        )}
        <ErrorNotice error={create.error}>
          Could not confirm creation. Check the profile list before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={create.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={create.isPending || !enabledProviders.length}>
            {create.isPending ? 'Creating…' : 'Create profile'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function CreateSource({ base, close, done }: { base: string; close: () => void; done: () => void }) {
  const [name, setName] = useState('')
  const [invalid, setInvalid] = useState(false)
  const create = useWrite((api) => api<Identified>(`${base}/knowledge-sources`, { name: name.trim() }), done)
  return (
    <Dialog title="New knowledge source" close={close} busy={create.isPending}>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!validName(name)) {
            setInvalid(true)
            return
          }
          if (!create.isPending) create.mutate()
        }}
      >
        <NameField
          label="Source name"
          value={name}
          set={(v) => {
            setName(v)
            setInvalid(false)
          }}
          invalid={invalid}
          readOnly={create.isPending}
        />
        <ErrorNotice error={create.error}>
          Could not confirm creation. Check the source list before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={create.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create source'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function AddDocument({
  base,
  source,
  close,
  done,
}: {
  base: string
  source: KnowledgeSource
  close: () => void
  done: () => void
}) {
  const [title, setTitle] = useState('')
  const [version, setVersion] = useState('')
  const [body, setBody] = useState('')
  const [invalid, setInvalid] = useState(false)
  const create = useWrite(
    (api) =>
      api<Identified>(`${base}/knowledge-sources/${source.id}/documents`, {
        title: title.trim(),
        version: version.trim(),
        body,
      }),
    done,
  )
  const bodyOk = body.length >= 1 && body.length <= 65536
  return (
    <Dialog title={`Add document to ${source.name}`} close={close} busy={create.isPending}>
      <p>Documents are chunked into ≤600-rune segments for retrieval. Body up to 65536 characters.</p>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const ok = validName(title) && validName(version) && bodyOk
          setInvalid(!ok)
          if (ok && !create.isPending) create.mutate()
        }}
      >
        <NameField
          label="Document title"
          value={title}
          set={setTitle}
          invalid={invalid}
          readOnly={create.isPending}
        />
        <label>
          Version *
          <input
            value={version}
            required
            maxLength={64}
            autoComplete="off"
            readOnly={create.isPending}
            onChange={(e) => setVersion(e.target.value)}
            placeholder="e.g. 1.0.0"
          />
        </label>
        <label>
          Body *
          <textarea
            className="long-body"
            value={body}
            required
            maxLength={65536}
            readOnly={create.isPending}
            onChange={(e) => setBody(e.target.value)}
            aria-invalid={body.length > 0 && !bodyOk}
          />
          <small>{body.length.toLocaleString()} / 65536 characters</small>
        </label>
        {invalid && <p role="alert">Title, version, and a non-empty body are required.</p>}
        <ErrorNotice error={create.error}>
          Could not confirm creation. Check the document list before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={create.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={create.isPending || !bodyOk}>
            {create.isPending ? 'Adding…' : 'Add document'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function CreateGrant({ base, close, done }: { base: string; close: () => void; done: () => void }) {
  const [agent, setAgent] = useState(AGENTS[0])
  const [tool, setTool] = useState(TOOLS[0])
  const create = useWrite((api) => api<Identified>(`${base}/tool-grants`, { agent, tool }), done)
  return (
    <Dialog title="New tool grant" close={close} busy={create.isPending}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!create.isPending) create.mutate()
        }}
      >
        <label>
          Agent
          <select value={agent} disabled={create.isPending} onChange={(e) => setAgent(e.target.value)}>
            {AGENTS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tool
          <select value={tool} disabled={create.isPending} onChange={(e) => setTool(e.target.value)}>
            {TOOLS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <ErrorNotice error={create.error}>
          Could not confirm creation. A grant for this pair may already exist.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={create.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create grant'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function SeedDefaults({
  base,
  close,
  done,
}: {
  base: string
  close: () => void
  done: (created: number) => void
}) {
  const seed = useWrite(
    (api) => api<{ created: number }>(`${base}/tool-grants/defaults`, {}),
    (r) => done(r.created),
  )
  return (
    <Dialog title="Seed default grants" close={close} busy={seed.isPending}>
      <p>Create any missing standard grants for the five agents. Existing grants are kept unchanged.</p>
      <ErrorNotice error={seed.error}>
        Could not confirm seeding. Check the grant list before retrying.
      </ErrorNotice>
      <div className="actions between">
        <button onClick={close} disabled={seed.isPending}>
          Cancel
        </button>
        <button className="primary" disabled={seed.isPending} onClick={() => seed.mutate()}>
          {seed.isPending ? 'Seeding…' : 'Seed defaults'}
        </button>
      </div>
    </Dialog>
  )
}
