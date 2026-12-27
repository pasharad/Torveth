import { expect, it } from 'vitest'
import { allowedAdapters, jobStatus, type JobState } from './gateway'
import {
  matchingRunners,
  resolveStart,
  specBytes,
  type Environment,
  type Runner,
  type RunSelection,
  type SpecInput,
} from './gateway'

const env: Environment = {
  id: 'env-1',
  name: 'Staging',
  mode: 'local',
  enabled: true,
  target: 'checkout',
  adapters: ['http', 'pytest'],
}
const selected: RunSelection = { mode: 'environment', environment: env.id, adapter: 'pytest' }

it('distinguishes every job lifecycle state, including an uncertain outcome', () => {
  const states: JobState[] = ['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED', 'OUTCOME_UNKNOWN']
  expect(states.map((state) => jobStatus(state).label)).toEqual([
    'Queued',
    'Running',
    'Completed',
    'Execution failed',
    'Cancelled',
    'Outcome unknown',
  ])
})

it('keeps the fixture request shape and sends environment requests without a scenario', () => {
  expect(resolveStart('v1', { mode: 'fixture', scenario: 'healthy' }, undefined)).toEqual({
    version: 'v1',
    scenario: 'healthy',
  })
  expect(resolveStart('v1', selected, [env])).toEqual({
    version: 'v1',
    environment: env.id,
    adapter: 'pytest',
  })
})
it('sends a chosen spec with either start shape and omits it when unselected', () => {
  const spec: SpecInput = { kind: 'requirements', text: '- GET /health' }
  expect(resolveStart('v1', { mode: 'fixture', scenario: 'healthy' }, undefined, undefined, spec)).toEqual({
    version: 'v1',
    scenario: 'healthy',
    spec,
  })
  expect(resolveStart('v1', selected, [env], undefined, spec)).toEqual({
    version: 'v1',
    environment: env.id,
    adapter: 'pytest',
    spec,
  })
  expect(resolveStart('v1', selected, [env], 'profile-1', spec)).toEqual({
    version: 'v1',
    environment: env.id,
    adapter: 'pytest',
    model_profile: 'profile-1',
    spec,
  })
  expect(
    resolveStart('v1', { mode: 'fixture', scenario: 'healthy' }, undefined, undefined, undefined),
  ).toEqual({
    version: 'v1',
    scenario: 'healthy',
  })
  expect(specBytes('a')).toBe(1)
  expect(specBytes('🧪')).toBe(4)
})
it('never substitutes a fixture for an unavailable or unsupported environment selection', () => {
  for (const environments of [
    undefined,
    [],
    [{ ...env, enabled: false }],
    [{ ...env, mode: 'cloud' as const }],
    [{ ...env, adapters: ['http'] }],
  ]) {
    expect(resolveStart('v1', selected, environments)).toBeUndefined()
  }
  expect(
    resolveStart('v1', { ...selected, adapter: 'other' }, [{ ...env, adapters: ['other'] }]),
  ).toBeUndefined()
})
it('only matches enabled runners for the exact mode, adapter and target, regardless of heartbeat', () => {
  const runner: Runner = { ...env, id: 'runner-1', last_seen: null, online: false }
  expect(
    matchingRunners(
      [
        runner,
        { ...runner, enabled: false },
        { ...runner, mode: 'cloud' },
        { ...runner, target: 'dev' },
        { ...runner, adapters: ['http'] },
      ],
      env,
      'pytest',
    ),
  ).toEqual([runner])
})

it('limits cloud to HTTP and matches the same cloud target without local fallback', () => {
  const cloud: Environment = { ...env, mode: 'cloud', adapters: ['http', 'pytest', 'playwright'] }
  const runner: Runner = { ...cloud, id: 'cloud-worker', online: true, last_seen: null }
  expect(allowedAdapters(cloud)).toEqual(['http'])
  expect(resolveStart('v1', { ...selected, adapter: 'playwright' }, [cloud])).toBeUndefined()
  expect(resolveStart('v1', { ...selected, adapter: 'http' }, [cloud])).toEqual({
    version: 'v1',
    environment: cloud.id,
    adapter: 'http',
  })
  expect(
    matchingRunners([{ ...runner, mode: 'local' }, { ...runner, target: 'other' }, runner], cloud, 'http'),
  ).toEqual([runner])
  expect(allowedAdapters({ ...cloud, adapters: ['playwright'] })).toEqual([])
})

it('pins a model profile into both start variants and omits it when unset', () => {
  expect(resolveStart('v1', { mode: 'fixture', scenario: 'healthy' }, undefined, 'profile-1')).toEqual({
    version: 'v1',
    scenario: 'healthy',
    model_profile: 'profile-1',
  })
  expect(resolveStart('v1', selected, [env], 'profile-1')).toEqual({
    version: 'v1',
    environment: env.id,
    adapter: 'pytest',
    model_profile: 'profile-1',
  })
  for (const unset of [undefined, '']) {
    expect(resolveStart('v1', { mode: 'fixture', scenario: 'healthy' }, undefined, unset)).toEqual({
      version: 'v1',
      scenario: 'healthy',
    })
    expect(resolveStart('v1', selected, [env], unset)).toEqual({
      version: 'v1',
      environment: env.id,
      adapter: 'pytest',
    })
  }
})

it('only allows Playwright on a local target declaring that adapter', () => {
  const browser = { ...selected, adapter: 'playwright' }
  expect(resolveStart('v1', browser, [env])).toBeUndefined()
  expect(resolveStart('v1', browser, [{ ...env, adapters: ['playwright'] }])).toEqual({
    version: 'v1',
    environment: env.id,
    adapter: 'playwright',
  })
})
