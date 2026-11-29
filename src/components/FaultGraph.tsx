import { useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import clsx from 'clsx';
import dagre from 'dagre';
import type { FaultTree, FTNode, Gap, NodeType } from '../types';
import { playClip } from '../voice';

export interface FaultGraphProps {
  tree: FaultTree;
  gaps: Gap[];
  activeGapIndex: number;
}

interface FTFlowNodeData extends Record<string, unknown> {
  kind: 'ft';
  ftNode: FTNode;
}

interface GhostFlowNodeData extends Record<string, unknown> {
  kind: 'ghost';
  gap: Gap;
  isActive: boolean;
}

type FlowNodeData = FTFlowNodeData | GhostFlowNodeData;

const NODE_WIDTH = 256;
const NODE_HEIGHT = 122;
const GHOST_WIDTH = 212;
const GHOST_HEIGHT = 86;

const TYPE_STYLES: Record<NodeType, { bg: string; chip: string; accent: string }> = {
  Symptom: {
    bg: 'bg-slate-50',
    chip: 'bg-slate-800 text-white',
    accent: 'border-l-4 border-l-slate-700',
  },
  SafetyLockout: {
    bg: 'bg-red-50',
    chip: 'bg-red-600 text-white',
    accent: 'border-l-4 border-l-red-600',
  },
  Check: {
    bg: 'bg-teal-50/70',
    chip: 'bg-teal-700 text-white',
    accent: 'border-l-4 border-l-teal-600',
  },
  Action: {
    bg: 'bg-green-50',
    chip: 'bg-green-700 text-white',
    accent: 'border-l-4 border-l-green-600',
  },
  Escalate: {
    bg: 'bg-rose-50',
    chip: 'bg-red-800 text-white',
    accent: 'border-l-4 border-l-red-800',
  },
};

function NodeTypeIcon({ type }: { type: NodeType }) {
  if (type === 'SafetyLockout' || type === 'Escalate') {
    return (
      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126z" />
      </svg>
    );
  }
  if (type === 'Check') {
    return (
      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9 5.25h.008v.008H12v-.008z" />
      </svg>
    );
  }
  if (type === 'Action') {
    return (
      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
      </svg>
    );
  }
  return (
    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h3l2.25-5.25 4.5 10.5 2.25-5.25h4.5" />
    </svg>
  );
}

function FTNodeCard({ data }: NodeProps<Node<FTFlowNodeData>>) {
  const [expanded, setExpanded] = useState(false);
  const { ftNode } = data;
  const tint = TYPE_STYLES[ftNode.type];
  const isVerified = ftNode.status === 'verified';

  const statusRing = isVerified
    ? 'border-2 border-solid border-green-600'
    : 'border-2 border-dashed border-amber-500';

  const safetyBorder =
    ftNode.type === 'SafetyLockout' && !isVerified ? 'border-2 border-red-600' : '';

  return (
    <div
      onClick={() => setExpanded((e) => !e)}
      className={clsx(
        'rounded-2xl p-3.5 shadow-md cursor-pointer select-none w-[256px] transition-shadow hover:shadow-lg',
        tint.bg,
        tint.accent,
        statusRing,
        safetyBorder
      )}
      data-testid={`graph-node-${ftNode.id}`}
    >
      <Handle type="target" position={Position.Top} className="!bg-slate-500 !w-2.5 !h-2.5" />
      <div className="flex items-center justify-between gap-1.5 mb-2">
        <span
          className={clsx(
            'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[16px] font-bold',
            tint.chip
          )}
        >
          <NodeTypeIcon type={ftNode.type} />
          <span>{ftNode.type}</span>
        </span>
        <div className="flex items-center gap-1.5">
          {ftNode.audio_clip_id && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void playClip(ftNode.audio_clip_id!);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-slate-300 text-[16px] font-bold text-slate-900 hover:bg-slate-100 shadow-sm"
              title="Play engineer's 4s clip"
            >
              <svg className="w-4 h-4 text-teal-700" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 010 12.728M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
              </svg>
              <span>4s</span>
            </button>
          )}
          {isVerified && (
            <span
              title="Verified & locked"
              aria-label="Verified"
              className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-green-100 text-green-700"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
              </svg>
            </span>
          )}
        </div>
      </div>

      <p
        className={clsx(
          'text-[16px] leading-snug text-slate-900 font-semibold',
          !expanded && 'line-clamp-2'
        )}
      >
        {ftNode.canonical_prompt}
      </p>

      {ftNode.suspected_part && (
        <p className="mt-1.5 text-[16px] font-bold text-red-900 bg-white/80 rounded-lg px-2 py-0.5 border border-red-200 truncate">
          Part: {ftNode.suspected_part}
        </p>
      )}
      <Handle type="source" position={Position.Bottom} className="!bg-slate-500 !w-2.5 !h-2.5" />
    </div>
  );
}

function GhostNodeCard({ data }: NodeProps<Node<GhostFlowNodeData>>) {
  const { gap, isActive } = data;
  return (
    <div
      className={clsx(
        'rounded-2xl border-2 border-dashed border-red-600 bg-red-50/95 p-3 w-[212px] text-center shadow-sm',
        isActive && 'animate-pulse shadow-[0_0_24px_rgba(220,38,38,0.6)] ring-2 ring-red-400'
      )}
      data-testid="graph-ghost-node"
      data-active={isActive ? 'true' : 'false'}
      data-gap-kind={gap.kind}
    >
      <Handle type="target" position={Position.Top} className="!bg-red-500 !w-2.5 !h-2.5" />
      <div className="w-8 h-8 mx-auto rounded-full bg-red-600 text-white text-xl font-extrabold flex items-center justify-center">
        ?
      </div>
      <div className="text-[16px] font-bold text-red-950 mt-1.5 leading-tight">
        {gap.kind.replace(/_/g, ' ')}
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-red-500 !w-2.5 !h-2.5" />
    </div>
  );
}

const nodeTypes = {
  ftNode: FTNodeCard,
  ghostNode: GhostNodeCard,
};

function buildGraphElements(
  tree: FaultTree,
  gaps: Gap[],
  activeGapIndex: number
): { nodes: Node<FlowNodeData>[]; edges: Edge[] } {
  const rawNodes: Node<FlowNodeData>[] = tree.nodes.map((n) => ({
    id: n.id,
    type: 'ftNode',
    position: { x: 0, y: 0 },
    data: { kind: 'ft', ftNode: n },
  }));

  const nodeMap = new Map(tree.nodes.map((n) => [n.id, n]));
  const rawEdges: Edge[] = [];

  for (const n of tree.nodes) {
    if (n.type === 'Check') {
      if (n.yes_next && nodeMap.has(n.yes_next)) {
        rawEdges.push({
          id: `e-${n.id}-yes-${n.yes_next}`,
          source: n.id,
          target: n.yes_next,
          label: 'YES',
          labelStyle: { fill: '#0f766e', fontWeight: 700, fontSize: 16 },
          labelBgStyle: { fill: '#f0fdfa', fillOpacity: 0.96 },
          labelBgPadding: [6, 4],
          labelBgBorderRadius: 6,
          markerEnd: { type: MarkerType.ArrowClosed, color: '#0d9488' },
          style: { stroke: '#0d9488', strokeWidth: 2.5 },
        });
      }
      if (n.no_next && nodeMap.has(n.no_next)) {
        rawEdges.push({
          id: `e-${n.id}-no-${n.no_next}`,
          source: n.id,
          target: n.no_next,
          label: 'NO',
          labelStyle: { fill: '#1e293b', fontWeight: 700, fontSize: 16 },
          labelBgStyle: { fill: '#f1f5f9', fillOpacity: 0.96 },
          labelBgPadding: [6, 4],
          labelBgBorderRadius: 6,
          markerEnd: { type: MarkerType.ArrowClosed, color: '#334155' },
          style: { stroke: '#334155', strokeWidth: 2.5 },
        });
      }
    } else if (n.next && nodeMap.has(n.next)) {
      rawEdges.push({
        id: `e-${n.id}-next-${n.next}`,
        source: n.id,
        target: n.next,
        markerEnd: { type: MarkerType.ArrowClosed, color: '#475569' },
        style: { stroke: '#475569', strokeWidth: 2.5 },
      });
    }
  }

  gaps.forEach((gap, idx) => {
    const isActive = idx === activeGapIndex;
    if (gap.kind === 'MISSING_SAFETY_LOCKOUT' && gap.node_id) {
      const ghostId = `ghost-safety-${idx}`;
      rawNodes.push({
        id: ghostId,
        type: 'ghostNode',
        position: { x: 0, y: 0 },
        data: { kind: 'ghost', gap, isActive },
      });

      const incomingIdx = rawEdges.findIndex((e) => e.target === gap.node_id);
      if (incomingIdx >= 0) {
        const incoming = rawEdges[incomingIdx];
        rawEdges.splice(incomingIdx, 1);
        rawEdges.push({
          id: `e-${incoming.source}-${ghostId}`,
          source: incoming.source,
          target: ghostId,
          label: incoming.label,
          animated: true,
          style: { stroke: '#dc2626', strokeDasharray: '6 5', strokeWidth: 2.5 },
        });
      }
      rawEdges.push({
        id: `e-${ghostId}-${gap.node_id}`,
        source: ghostId,
        target: gap.node_id,
        animated: true,
        style: { stroke: '#dc2626', strokeDasharray: '6 5', strokeWidth: 2.5 },
      });
    } else if (
      (gap.kind === 'MISSING_YES_BRANCH' || gap.kind === 'MISSING_NO_BRANCH') &&
      gap.node_id
    ) {
      const ghostId = `ghost-branch-${idx}`;
      rawNodes.push({
        id: ghostId,
        type: 'ghostNode',
        position: { x: 0, y: 0 },
        data: { kind: 'ghost', gap, isActive },
      });
      rawEdges.push({
        id: `e-${gap.node_id}-${ghostId}`,
        source: gap.node_id,
        target: ghostId,
        label: gap.kind === 'MISSING_YES_BRANCH' ? 'YES ?' : 'NO ?',
        labelStyle: { fill: '#b91c1c', fontWeight: 700, fontSize: 16 },
        labelBgStyle: { fill: '#fef2f2', fillOpacity: 0.96 },
        labelBgPadding: [6, 4],
        labelBgBorderRadius: 6,
        animated: true,
        style: { stroke: '#dc2626', strokeDasharray: '6 5', strokeWidth: 2.5 },
      });
    }
  });

  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'TB', nodesep: 34, ranksep: 44 });

  for (const node of rawNodes) {
    const isGhost = node.type === 'ghostNode';
    g.setNode(node.id, {
      width: isGhost ? GHOST_WIDTH : NODE_WIDTH,
      height: isGhost ? GHOST_HEIGHT : NODE_HEIGHT,
    });
  }
  for (const edge of rawEdges) {
    g.setEdge(edge.source, edge.target);
  }
  dagre.layout(g);

  const layoutedNodes = rawNodes.map((node) => {
    const pos = g.node(node.id);
    const isGhost = node.type === 'ghostNode';
    const w = isGhost ? GHOST_WIDTH : NODE_WIDTH;
    const h = isGhost ? GHOST_HEIGHT : NODE_HEIGHT;
    return {
      ...node,
      position: {
        x: pos.x - w / 2,
        y: pos.y - h / 2,
      },
    };
  });

  return { nodes: layoutedNodes, edges: rawEdges };
}

export function FaultGraph({ tree, gaps, activeGapIndex }: FaultGraphProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const { nodes, edges } = useMemo(
    () => buildGraphElements(tree, gaps, activeGapIndex),
    [tree, gaps, activeGapIndex]
  );

  const selectedNode = selectedNodeId
    ? tree.nodes.find((n) => n.id === selectedNodeId) ?? null
    : null;

  const layoutKey = `${tree.id}-${tree.nodes.length}-${gaps.length}-${activeGapIndex}-${tree.status}`;

  return (
    <div className="space-y-3" data-testid="fault-graph">
      <div className="h-[400px] lg:h-[520px] w-full rounded-3xl border-2 border-slate-200 bg-white overflow-hidden shadow-sm">
        <ReactFlow
          key={layoutKey}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.12 }}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={true}
          zoomOnPinch={true}
          panOnDrag={true}
          minZoom={0.3}
          maxZoom={1.8}
          onNodeClick={(_ev, node) => {
            if (node.type === 'ftNode') {
              setSelectedNodeId((cur) => (cur === node.id ? null : node.id));
            }
          }}
        >
          <Background gap={18} color="#cbd5e1" />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      {selectedNode && (
        <div className="rounded-2xl bg-white border border-slate-300 p-3.5 shadow-sm space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-bold text-teal-800 text-[16px]">
              {selectedNode.id} ({selectedNode.type})
            </span>
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              className="text-[16px] font-bold text-slate-600 hover:text-slate-900"
            >
              Close
            </button>
          </div>
          <p className="text-[16px] font-semibold text-slate-900">{selectedNode.canonical_prompt}</p>
          {selectedNode.suspected_part && (
            <p className="text-[16px] font-bold text-red-900">
              Suspected part: {selectedNode.suspected_part}
            </p>
          )}
        </div>
      )}

      <div className="inline-flex flex-wrap items-center gap-4 text-[16px] px-4 py-2 rounded-full bg-white border border-slate-200 text-slate-800 font-semibold shadow-sm">
        <span className="inline-flex items-center gap-2">
          <span className="w-4 h-4 rounded border-2 border-dashed border-amber-500 inline-block" />
          Draft
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-4 h-4 rounded border-2 border-red-600 border-dashed bg-red-50 inline-block" />
          Gap (?)
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-4 h-4 rounded border-2 border-green-600 bg-green-50 inline-block" />
          Verified
        </span>
      </div>
    </div>
  );
}
