import { useRef, useState } from 'react'
import { type Workspace, useRead, useWrite, validName } from './control'
import { date } from './run-model'
import { Badge, Dialog, ErrorNotice, Header, Resource } from './ui'
import './members.css'

type Member = { actor: string; name: string; role: string; disabled: boolean }
type AuditRow = { seq: number; actor: string; action: string; resource: string; occurred_at: string }
type Provisioned = { id: string; token: string; name: string; role: string }

export default function MembersView({
  base,
  workspace,
  actor,
}: {
  base: string
  workspace: Workspace
  actor: string
}) {
  const members = useRead<Member[]>(`${base}/members`)
  const audit = useRead<AuditRow[]>(`${base}/audit`)
  const [notice, setNotice] = useState('')
  const [provisionOpen, setProvisionOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [provisioned, setProvisioned] = useState<Provisioned>()
  function done(message: string) {
    setNotice(message)
    setProvisionOpen(false)
    setAddOpen(false)
    members.refetch()
    audit.refetch()
  }
  return (
    <>
      <Header path={workspace.name} title="Members">
        <p>
          Workspace owners and admins manage who can sign in and what they can do here. Provisioning creates a
          principal and shows its bearer token once — hand it to the person through a secure channel; Studio
          never stores or re-displays it.
        </p>
        <div className="actions">
          <button className="primary" onClick={() => setProvisionOpen(true)}>
            Provision teammate
          </button>
          <button onClick={() => setAddOpen(true)}>Add existing principal</button>
          <button
            onClick={() => {
              members.refetch()
              audit.refetch()
            }}
            disabled={members.isFetching}
          >
            {members.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </Header>
      {provisioned && (
        <div className="notice" role="status">
          <p>
            <strong>{provisioned.name}</strong> ({provisioned.role}) was provisioned. Copy this token now —
            it will not be shown again:
          </p>
          <p className="member-token">{provisioned.token}</p>
          <button
            onClick={() => {
              setProvisioned(undefined)
              done('Token acknowledged; it is no longer displayed.')
            }}
          >
            Done — token saved securely
          </button>
        </div>
      )}
      {notice && (
        <p className="notice wrap" role="status">
          {notice}
        </p>
      )}
      <section className="panel stack" aria-label="Workspace members">
        <Resource query={members} name="members">
          {(items) =>
            items.length ? (
              items.map((m) => (
                <MemberRow
                  key={m.actor}
                  base={base}
                  member={m}
                  self={m.actor === actor}
                  callerRole={workspace.role}
                  done={done}
                />
              ))
            ) : (
              <p>No members recorded yet. Provision a teammate to get started.</p>
            )
          }
        </Resource>
      </section>
      <section className="panel stack" aria-label="Audit trail">
        <h3>Audit trail</h3>
        <p>Recent committed changes in this workspace, newest first.</p>
        <Resource query={audit} name="audit trail">
          {(items) =>
            items.length ? (
              <div className="stack">
                {items.map((a) => (
                  <div className="member-row" key={a.seq}>
                    <div className="actions between">
                      <strong>{a.action}</strong>
                      <small>{date(a.occurred_at)}</small>
                    </div>
                    <small className="wrap">
                      actor {a.actor.slice(0, 8)} · resource {a.resource}
                    </small>
                  </div>
                ))}
              </div>
            ) : (
              <p>No audit events recorded yet.</p>
            )
          }
        </Resource>
      </section>
      {provisionOpen && (
        <ProvisionDialog
          base={base}
          callerRole={workspace.role}
          close={() => setProvisionOpen(false)}
          done={(p) => {
            setProvisioned(p)
            done(`Provisioned ${p.name} as ${p.role}.`)
          }}
        />
      )}
      {addOpen && (
        <AddPrincipalDialog
          base={base}
          callerRole={workspace.role}
          close={() => setAddOpen(false)}
          done={() => done('Principal added.')}
        />
      )}
    </>
  )
}

function MemberRow({
  base,
  member,
  self,
  callerRole,
  done,
}: {
  base: string
  member: Member
  self: boolean
  callerRole: Workspace['role']
  done: (message: string) => void
}) {
  const privileged = member.role === 'admin' || member.role === 'owner'
  const canEdit = callerRole === 'admin' || !privileged
  const highlighted = privileged
  const chosenRole = useRef(member.role)
  const setRole = useWrite(
    (api) => api(`${base}/members/${member.actor}`, { role: chosenRole.current }, 'PUT'),
    () => done(`${member.name} role updated.`),
  )
  const [pendingRole, setPendingRole] = useState(member.role)
  const setDisabled = useWrite(
    (api) => api(`${base}/principals/${member.actor}`, { disabled: !member.disabled }, 'PUT'),
    () => done(member.disabled ? `${member.name} re-enabled.` : `${member.name} disabled; existing sessions stop working.`),
  )
  return (
    <div className="member-row stack" aria-label={member.name}>
      <div className="actions between">
        <strong>
          {member.name}
          {self ? ' (you)' : ''}
        </strong>
        <div className="actions">
          {member.disabled && <Badge value={{ label: 'Disabled', tone: 'warning' }} />}
          <Badge value={{ label: member.role, tone: highlighted ? 'success' : undefined }} />
        </div>
      </div>
      <dl className="member-facts">
        <div>
          <dt>Principal ID</dt>
          <dd>{member.actor}</dd>
        </div>
        <div>
          <dt>Access</dt>
          <dd>{member.disabled ? 'Disabled — token rejected at sign-in' : 'Enabled'}</dd>
        </div>
      </dl>
      {!self && canEdit && (
        <div className="actions between">
          <label>
            Role
            <select
              value={pendingRole}
              disabled={setRole.isPending || setDisabled.isPending}
              onChange={(e) => {
                chosenRole.current = e.target.value
                setPendingRole(e.target.value)
                setRole.mutate()
              }}
              aria-label={`Role for ${member.name}`}
            >
              <option value="viewer">Viewer — read only</option>
              <option value="editor">Editor — create, run, approve</option>
              {callerRole === 'admin' && <option value="owner">Owner — manage members, trust and credentials</option>}
              {callerRole === 'admin' && <option value="admin">Admin — manage step types and everything below</option>}
              <option value="removed">Removed — no access</option>
            </select>
          </label>
          <button
            disabled={setDisabled.isPending}
            onClick={() => setDisabled.mutate()}
            aria-label={`${member.disabled ? 'Enable' : 'Disable'} ${member.name}`}
          >
            {member.disabled ? 'Enable principal' : 'Disable principal'}
          </button>
        </div>
      )}
      {privileged && (
        <small>
          {member.role === 'admin'
            ? 'Workspace admins manage step types, members, trust, and credentials.'
            : 'Workspace owners manage members, trust, and credentials.'}
        </small>
      )}
      <ErrorNotice error={setRole.error ?? setDisabled.error}>Could not save the change.</ErrorNotice>
    </div>
  )
}

function ProvisionDialog({
  base,
  callerRole,
  close,
  done,
}: {
  base: string
  callerRole: Workspace['role']
  close: () => void
  done: (p: Provisioned) => void
}) {
  const [name, setName] = useState('')
  const [role, setRole] = useState('editor')
  const [invalid, setInvalid] = useState(false)
  const create = useWrite(
    (api) => api<Provisioned>(`${base}/principals`, { name: name.trim(), role }),
    done,
  )
  return (
    <Dialog title="Provision teammate" close={close} busy={create.isPending}>
      <p>
        Creates a principal with a new bearer token and adds them to this workspace. The token is shown
        once, here, after creation.
      </p>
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
        <label>
          Teammate name *
          <input
            required
            maxLength={128}
            autoComplete="off"
            readOnly={create.isPending}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setInvalid(false)
            }}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'provision-name-error' : undefined}
            placeholder="e.g. qa-teammate"
          />
        </label>
        {invalid && (
          <p role="alert" id="provision-name-error">
            Enter a valid name (at most 128 UTF-8 bytes).
          </p>
        )}
        <label>
          Workspace role *
          <select value={role} disabled={create.isPending} onChange={(e) => setRole(e.target.value)}>
            <option value="viewer">Viewer — read only</option>
            <option value="editor">Editor — create, run, approve</option>
            {callerRole === 'admin' && (
              <option value="owner">Owner — full control, including members and trust</option>
            )}
            {callerRole === 'admin' && (
              <option value="admin">Admin — full control, including step types</option>
            )}
          </select>
        </label>
        <ErrorNotice error={create.error}>Could not provision. A principal with that name may already exist.</ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={create.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={create.isPending || !name.trim()}>
            {create.isPending ? 'Provisioning…' : 'Provision'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function AddPrincipalDialog({
  base,
  callerRole,
  close,
  done,
}: {
  base: string
  callerRole: Workspace['role']
  close: () => void
  done: () => void
}) {
  const [id, setId] = useState('')
  const [role, setRole] = useState('viewer')
  const [invalid, setInvalid] = useState(false)
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const add = useWrite((api) => api(`${base}/members/${id.trim()}`, { role }, 'PUT'), done)
  return (
    <Dialog title="Add existing principal" close={close} busy={add.isPending}>
      <p>
        For someone already provisioned on this control plane (for example with{' '}
        <code>bin/control provision</code>). New teammates usually just need Provision above.
      </p>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!uuid.test(id.trim())) {
            setInvalid(true)
            return
          }
          if (!add.isPending) add.mutate()
        }}
      >
        <label>
          Principal ID *
          <input
            required
            autoComplete="off"
            readOnly={add.isPending}
            value={id}
            onChange={(e) => {
              setId(e.target.value)
              setInvalid(false)
            }}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'add-id-error' : undefined}
            placeholder="00000000-0000-0000-0000-000000000000"
          />
        </label>
        {invalid && (
          <p role="alert" id="add-id-error">
            Enter the principal UUID exactly as provisioned.
          </p>
        )}
        <label>
          Workspace role *
          <select value={role} disabled={add.isPending} onChange={(e) => setRole(e.target.value)}>
            <option value="viewer">Viewer — read only</option>
            <option value="editor">Editor — create, run, approve</option>
            {callerRole === 'admin' && (
              <option value="owner">Owner — full control, including members and trust</option>
            )}
            {callerRole === 'admin' && (
              <option value="admin">Admin — full control, including step types</option>
            )}
          </select>
        </label>
        <ErrorNotice error={add.error}>Could not add this principal.</ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={add.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={add.isPending || !id.trim()}>
            {add.isPending ? 'Adding…' : 'Add principal'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
