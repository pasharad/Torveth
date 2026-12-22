import { useEffect } from 'react'
import { useRead } from './control'
import { adapterLabel, jobStatus, type Job } from './gateway'
import { date, terminal } from './run-model'
import { Badge, Resource } from './ui'

export function RunJobs({ path, runState }: { path: string; runState: string }) {
  const complete = terminal(runState)
  const jobs = useRead<Job[]>(`${path}/jobs`, (q) => {
    if (complete && !q.state.data?.some((job) => job.state === 'QUEUED' || job.state === 'RUNNING'))
      return false
    return q.state.error ? 6000 : 2500
  })
  const { refetch } = jobs
  useEffect(() => {
    if (complete) refetch()
  }, [complete, refetch])
  return (
    <section className="panel stack" aria-label="Execution jobs">
      <div className="actions between">
        <h3>Execution jobs</h3>
        <button disabled={jobs.isFetching} onClick={() => refetch()}>
          Refresh jobs
        </button>
      </div>
      <p>Job status describes runner execution. Open the test report for HTTP verdicts.</p>
      <Resource query={jobs} name="execution jobs">
        {(items) =>
          items.length ? (
            <>
              <span role="status" className="sr-only">
                {items.map((job) => `${job.node}: ${jobStatus(job.state).label}`).join('; ')}
              </span>
              {items.map((job) => (
                <article key={job.id} className="gate stack" aria-label={`Job for ${job.node}`}>
                  <div className="actions between">
                    <strong>{job.node}</strong>
                    <Badge value={jobStatus(job.state)} />
                  </div>
                  <dl className="gateway-facts">
                    <div>
                      <dt>Job ID</dt>
                      <dd>{job.id}</dd>
                    </div>
                    <div>
                      <dt>Runner</dt>
                      <dd>{job.runner ?? 'Unassigned'}</dd>
                    </div>
                    <div>
                      <dt>Adapter</dt>
                      <dd>{adapterLabel(job.adapter)}</dd>
                    </div>
                    <div>
                      <dt>Mode</dt>
                      <dd>{job.mode}</dd>
                    </div>
                    <div>
                      <dt>Created</dt>
                      <dd>{date(job.created_at)}</dd>
                    </div>
                    <div>
                      <dt>Updated</dt>
                      <dd>{date(job.updated_at)}</dd>
                    </div>
                  </dl>
                  {job.state === 'QUEUED' && !job.runner && <p>Waiting for an eligible runner.</p>}
                  {job.state === 'OUTCOME_UNKNOWN' && (
                    <p className="notice warning">
                      The outcome is unknown. Verify the target’s state before starting another run.
                    </p>
                  )}
                  {job.error && (
                    <p className={`notice ${job.state === 'FAILED' ? 'error' : 'warning'}`}>{job.error}</p>
                  )}
                </article>
              ))}
            </>
          ) : (
            <p>{complete ? 'No execution jobs were recorded for this run.' : 'No execution jobs yet.'}</p>
          )
        }
      </Resource>
    </section>
  )
}
