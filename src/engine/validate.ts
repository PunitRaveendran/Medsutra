import type { FaultTree, FTNode, Gap } from '../types';

function getOutgoingTargets(node: FTNode): string[] {
  if (node.type === 'Check') {
    const targets: string[] = [];
    if (node.yes_next) targets.push(node.yes_next);
    if (node.no_next) targets.push(node.no_next);
    return targets;
  }
  return node.next ? [node.next] : [];
}

/**
 * Pure, synchronous, deterministic FaultTree validator.
 * Returns gaps ordered: safety gaps first, then branch gaps, then structural gaps.
 */
export function validate(tree: FaultTree): Gap[] {
  const nodeMap = new Map<string, FTNode>();
  for (const node of tree.nodes) {
    nodeMap.set(node.id, node);
  }

  const safetyGaps: Gap[] = [];
  const branchGaps: Gap[] = [];
  const structuralGaps: Gap[] = [];

  if (!nodeMap.has(tree.root)) {
    structuralGaps.push({
      kind: 'DANGLING_REF',
      node_id: tree.root,
      message_en: `Root node "${tree.root}" does not exist in nodes.`,
    });
    return structuralGaps;
  }

  // 1 & 2 & 3 & 5: Traverse in DFS order from root to check dangling refs, cycles, reachability, and Check branches
  const reachable = new Set<string>();
  const visiting = new Set<string>();
  const cycleReported = new Set<string>();
  const danglingReported = new Set<string>();
  const branchReported = new Set<string>();
  const traversalOrder: string[] = [];

  function dfs(nodeId: string): void {
    const node = nodeMap.get(nodeId);
    if (!node) return;

    if (!reachable.has(nodeId)) {
      reachable.add(nodeId);
      traversalOrder.push(nodeId);
    }

    if (node.type === 'Check') {
      if (!node.yes_next && !branchReported.has(`${node.id}:yes`)) {
        branchReported.add(`${node.id}:yes`);
        const thresh = node.threshold
          ? ` [threshold: ${node.threshold.op} ${node.threshold.value} ${node.threshold.unit}]`
          : '';
        branchGaps.push({
          kind: 'MISSING_YES_BRANCH',
          node_id: node.id,
          message_en: `Check "${node.id}" (${node.canonical_prompt})${thresh} is missing a YES branch.`,
        });
      }
      if (!node.no_next && !branchReported.has(`${node.id}:no`)) {
        branchReported.add(`${node.id}:no`);
        const thresh = node.threshold
          ? ` [threshold: ${node.threshold.op} ${node.threshold.value} ${node.threshold.unit}]`
          : '';
        branchGaps.push({
          kind: 'MISSING_NO_BRANCH',
          node_id: node.id,
          message_en: `Check "${node.id}" (${node.canonical_prompt})${thresh} is missing a NO branch.`,
        });
      }
    }

    visiting.add(nodeId);

    const refsToCheck: Array<{ label: string; target?: string }> =
      node.type === 'Check'
        ? [
            { label: 'yes_next', target: node.yes_next },
            { label: 'no_next', target: node.no_next },
          ]
        : [
            { label: 'next', target: node.next },
            ...(node.yes_next ? [{ label: 'yes_next', target: node.yes_next }] : []),
            ...(node.no_next ? [{ label: 'no_next', target: node.no_next }] : []),
          ];

    for (const { label, target } of refsToCheck) {
      if (!target) continue;
      if (!nodeMap.has(target)) {
        const key = `${node.id}:${label}:${target}`;
        if (!danglingReported.has(key)) {
          danglingReported.add(key);
          structuralGaps.push({
            kind: 'DANGLING_REF',
            node_id: node.id,
            message_en: `Node "${node.id}" ${label} points to missing node "${target}".`,
          });
        }
        continue;
      }
      if (visiting.has(target)) {
        if (!cycleReported.has(target)) {
          cycleReported.add(target);
          structuralGaps.push({
            kind: 'CYCLE',
            node_id: target,
            message_en: `Cycle detected involving node "${target}".`,
          });
        }
        continue;
      }
      if (!reachable.has(target)) {
        dfs(target);
      }
    }

    visiting.delete(nodeId);
  }

  dfs(tree.root);

  // Check dangling refs on unreachable nodes too so no broken pointer hides
  for (const node of tree.nodes) {
    if (!reachable.has(node.id)) {
      structuralGaps.push({
        kind: 'UNREACHABLE',
        node_id: node.id,
        message_en: `Node "${node.id}" is unreachable from root "${tree.root}".`,
      });
      for (const target of getOutgoingTargets(node)) {
        if (!nodeMap.has(target)) {
          const key = `${node.id}:unreach:${target}`;
          if (!danglingReported.has(key)) {
            danglingReported.add(key);
            structuralGaps.push({
              kind: 'DANGLING_REF',
              node_id: node.id,
              message_en: `Node "${node.id}" points to missing node "${target}".`,
            });
          }
        }
      }
    }
  }

  // 4. MISSING_SAFETY_LOCKOUT:
  // Every Check or Action must have EVERY path from root pass through at least one SafetyLockout.
  // Report the first Check/Action reached without one in BFS traversal order.
  const bfsQueue: Array<{ id: string; hasSafety: boolean }> = [
    { id: tree.root, hasSafety: nodeMap.get(tree.root)?.type === 'SafetyLockout' },
  ];
  const seenSafetyStates = new Set<string>();
  let foundMissingSafety = false;

  while (bfsQueue.length > 0 && !foundMissingSafety) {
    const item = bfsQueue.shift()!;
    const node = nodeMap.get(item.id);
    if (!node) continue;

    const currentHasSafety = item.hasSafety || node.type === 'SafetyLockout';
    const stateKey = `${item.id}:${currentHasSafety ? '1' : '0'}`;
    if (seenSafetyStates.has(stateKey)) continue;
    seenSafetyStates.add(stateKey);

    if ((node.type === 'Check' || node.type === 'Action') && !currentHasSafety) {
      safetyGaps.push({
        kind: 'MISSING_SAFETY_LOCKOUT',
        node_id: node.id,
        message_en: `Step "${node.id}" (${node.canonical_prompt}) can be reached without a SafetyLockout.`,
      });
      foundMissingSafety = true;
      break;
    }

    for (const nextId of getOutgoingTargets(node)) {
      if (nodeMap.has(nextId)) {
        bfsQueue.push({ id: nextId, hasSafety: currentHasSafety });
      }
    }
  }

  return [...safetyGaps, ...branchGaps, ...structuralGaps];
}
