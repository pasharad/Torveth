import { expect, it } from 'vitest'
import { artifactError, artifactState, readArtifact, type Artifact } from './artifact'
import { ControlError } from './control'

const log: Artifact = {
  id: 'a',
  job: 'j',
  runner: 'r',
  node: 'execute',
  adapter: 'http',
  target: 'shop',
  mode: 'cloud',
  created_at: '2026-12-21T10:00:00Z',
  expires_at: '2026-12-22T10:00:00Z',
  available: true,
  kind: 'log',
  media_type: 'text/plain',
  size_bytes: 4,
  digest: 'sha256:example',
}

it('disables expired, unavailable and mismatched files', () => {
  const before = Date.parse(log.created_at)
  expect(artifactState(log, before)).toBe('Available')
  expect(artifactState(log, Date.parse(log.expires_at))).toBe('Expired')
  expect(artifactState({ ...log, available: false }, before)).toBe('Unavailable')
  expect(artifactState({ ...log, kind: 'screenshot' }, before)).toBe('Unsupported format')
})

it('previews JSON as readable text while keeping the original bytes for download', async () => {
  const raw = '{"result":200}'
  const data = await readArtifact(
    new Response(raw, { headers: { 'Content-Type': 'application/json; charset=utf-8' } }),
    { ...log, kind: 'report', media_type: 'application/json', size_bytes: raw.length },
  )
  expect(data.text).toContain('"result": 200')
  expect(await data.file.text()).toBe(raw)
})

it('rejects an unexpected content type, size and invalid screenshot signature', async () => {
  const file = (type: string) =>
    new Response('oops', { headers: { 'Content-Type': type, 'X-Request-ID': 'request-1' } })
  await expect(readArtifact(file('text/html'), log)).rejects.toMatchObject({ requestId: 'request-1' })
  await expect(readArtifact(file('text/plain'), { ...log, size_bytes: 8 })).rejects.toThrow('size')
  await expect(
    readArtifact(file('image/png'), { ...log, kind: 'screenshot', media_type: 'image/png' }),
  ).rejects.toThrow('PNG')
  expect(artifactError(new ControlError('gone', 410, 'request-2'))).toMatchObject({
    status: 410,
    requestId: 'request-2',
    message: 'This artifact expired or was removed.',
  })
})
