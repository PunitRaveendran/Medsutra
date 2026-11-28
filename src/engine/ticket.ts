import type { FaultTree, FTNode, LangCode, Ticket } from '../types';

function formatYyyymmdd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function buildTicket(args: {
  tree: FaultTree | null;
  path: string[];
  symptom_text: string;
  lang: LangCode;
  ward?: string;
}): Ticket {
  const now = new Date();
  const rand4 = String(Math.floor(1000 + Math.random() * 9000));
  const ticket_id = `BMMP-${formatYyyymmdd(now)}-${rand4}`;

  if (!args.tree) {
    return {
      ticket_id,
      created_at: now.toISOString(),
      device_id: 'UNKNOWN',
      ward: args.ward?.trim() || undefined,
      symptom: args.symptom_text,
      checks_ruled_out: [],
      suspected_part: null,
      reason: 'NO_VERIFIED_GUIDE',
      reporter_lang: args.lang,
    };
  }

  const nodeMap = new Map<string, FTNode>();
  for (const n of args.tree.nodes) {
    nodeMap.set(n.id, n);
  }

  const checks_ruled_out: string[] = [];
  let suspected_part: string | null = null;

  for (const entry of args.path) {
    const [nodeId, answer] = entry.split(':');
    const node = nodeMap.get(nodeId);
    if (!node) continue;

    if (node.type === 'Escalate') {
      suspected_part = node.suspected_part ?? suspected_part;
      continue;
    }

    if (node.type === 'Check' && (answer === 'YES' || answer === 'NO')) {
      const nextId = answer === 'YES' ? node.yes_next : node.no_next;
      const nextNode = nextId ? nodeMap.get(nextId) : undefined;
      // A check was ruled out if its answer moved to another Check/SafetyLockout,
      // OR if it was a NO answer (meaning the checked condition was not present).
      const movedOn = nextNode?.type === 'Check' || nextNode?.type === 'SafetyLockout';
      const ruledOutByNo = answer === 'NO' && nextNode?.type !== 'Action';
      if (movedOn || ruledOutByNo) {
        checks_ruled_out.push(`${node.canonical_prompt} → ${answer}`);
      }
    }
  }

  return {
    ticket_id,
    created_at: now.toISOString(),
    device_id: args.tree.device_id,
    ward: args.ward?.trim() || undefined,
    symptom: args.symptom_text,
    checks_ruled_out,
    suspected_part,
    reason: 'ESCALATE_NODE',
    reporter_lang: args.lang,
  };
}

export function ticketToText(t: Ticket): string {
  const lines = [
    'BMMP Maintenance Ticket',
    `Ticket ID: ${t.ticket_id}`,
    `Date/Time: ${t.created_at}`,
    `Device ID: ${t.device_id}`,
    `Ward: ${t.ward || 'Not specified'}`,
    `Symptom: ${t.symptom}`,
    `Checks Ruled Out:`,
    ...(t.checks_ruled_out.length > 0
      ? t.checks_ruled_out.map((c) => `  - ${c}`)
      : ['  - None']),
    `Suspected Spare Part: ${t.suspected_part ?? 'None identified'}`,
    `Reason: ${t.reason}`,
    `Reporter Language: ${t.reporter_lang}`,
  ];
  return lines.join('\n');
}
