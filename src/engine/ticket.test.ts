import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/o2_low_purity.json';
import type { FaultTree } from '../types';
import { buildTicket, ticketToText } from './ticket';

const tree = fixture as FaultTree;

describe('buildTicket & ticketToText', () => {
  it('builds a ticket for the escalation path with ruled-out checks and suspected part', () => {
    const ticket = buildTicket({
      tree,
      path: [
        'sym_low_purity',
        'safe_unplug',
        'chk_filter:NO',
        'chk_psi:YES',
        'esc_cupseal',
      ],
      symptom_text: 'Ward 2 oxygen machine la red light eriyudhu, 72% kaatudhu',
      lang: 'ta',
      ward: 'Ward 2',
    });

    expect(ticket.ticket_id).toMatch(/^BMMP-\d{8}-\d{4}$/);
    expect(ticket.device_id).toBe('OC-10LPM');
    expect(ticket.ward).toBe('Ward 2');
    expect(ticket.suspected_part).toBe('Compressor cup seal kit');
    expect(ticket.reason).toBe('ESCALATE_NODE');
    expect(ticket.reporter_lang).toBe('ta');
    expect(ticket.checks_ruled_out).toEqual([
      'Is the rear foam filter clogged with dust? → NO',
    ]);

    const plain = ticketToText(ticket);
    expect(plain).toContain('BMMP Maintenance Ticket');
    expect(plain).toContain('Compressor cup seal kit');
  });

  it('builds a NO_VERIFIED_GUIDE ticket when tree is null', () => {
    const ticket = buildTicket({
      tree: null,
      path: [],
      symptom_text: 'ventilator alarm beeping',
      lang: 'en',
    });

    expect(ticket.reason).toBe('NO_VERIFIED_GUIDE');
    expect(ticket.device_id).toBe('UNKNOWN');
    expect(ticket.suspected_part).toBeNull();
    expect(ticket.checks_ruled_out).toEqual([]);
  });
});
