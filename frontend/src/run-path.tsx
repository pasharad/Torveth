import { useState } from 'react'
import { nodeLabel, parseGraph, readConfig } from './graph'
import { conditionOutput, nodeStatus, wireExecution, type Run } from './run-model'
import { Badge, Dialog } from './ui'
import { WorkflowCanvas } from './workflow-canvas'

const pathLabels = { observed: 'Observed path', skipped: 'Skipped path', unconfirmed: 'Path unconfirmed' }

export default function RunPath({ run }: { run: Run }) {
  const [selected, setSelected] = useState<string>()
  const graph = parseGraph(run.plan.Graph)
  if (!graph)
    return (
      <p role="alert" className="notice">
        This published graph format is unavailable in the execution view.
      </p>
    )
  const node = graph.nodes.find((n) => n.id === selected)
  const status = node && run.report?.Nodes?.[node.id]
  const config = readConfig(node?.config)
  const output = node?.component === 'condition@1.0.0' ? conditionOutput(run, node.id) : undefined
  return (
    <>
      <WorkflowCanvas
        graph={graph}
        editable={false}
        invalid={[]}
        selected={selected}
        inspect={setSelected}
        execution={{
          node: (id) => nodeStatus(run.report?.Nodes?.[id]?.State),
          wire: (wire) => {
            const state = wireExecution(run, wire)
            return { state, label: pathLabels[state] }
          },
        }}
      />
      {node && (
        <Dialog title={nodeLabel(node)} close={() => setSelected(undefined)}>
          <Badge value={nodeStatus(status?.State)} />
          <dl className="facts">
            <div>
              <dt>Node ID</dt>
              <dd>{node.id}</dd>
            </div>
            <div>
              <dt>Component</dt>
              <dd>{node.component}</dd>
            </div>
            {typeof config?.timeout_seconds === 'number' && (
              <div>
                <dt>Timeout</dt>
                <dd>{config.timeout_seconds} seconds</dd>
              </div>
            )}
            {node.component === 'condition@1.0.0' && (
              <div>
                <dt>Selected output</dt>
                <dd>{output === 'pass' ? 'Pass' : output === 'fail' ? 'Fail' : 'Unconfirmed'}</dd>
              </div>
            )}
            {status?.ExecutionID && (
              <div>
                <dt>Execution ID</dt>
                <dd>{status.ExecutionID}</dd>
              </div>
            )}
          </dl>
          {status?.Summary && (
            <section className="stack">
              <h3>Summary</h3>
              <p className="node-summary">{status.Summary}</p>
            </section>
          )}
          <div>
            <button onClick={() => setSelected(undefined)}>Close</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
