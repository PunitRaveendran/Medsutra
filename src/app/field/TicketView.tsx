import { useState } from 'react';
import { ticketToText } from '../../engine';
import type { Ticket } from '../../types';

export interface TicketViewProps {
  ticket: Ticket;
  canonicalSymptom?: string;
  onUpdateWard: (ward: string) => void;
  onNewCase: () => void;
}

export function TicketView({
  ticket,
  canonicalSymptom,
  onUpdateWard,
  onNewCase,
}: TicketViewProps) {
  const [copied, setCopied] = useState(false);

  const plainText = ticketToText(ticket);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const el = document.createElement('textarea');
      el.value = plainText;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `BMMP Ticket ${ticket.ticket_id}`,
          text: plainText,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await handleCopy();
  };

  const handleDownload = () => {
    const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ticket.ticket_id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="clinical-card rounded-3xl overflow-hidden border-2 border-slate-300"
      data-testid="ticket-view"
    >
      {/* Official CMMS / BMMP Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white px-5 py-5 flex items-start justify-between gap-3 flex-wrap">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-teal-300 text-[16px] font-bold uppercase tracking-wider">
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z"
              />
            </svg>
            <span>Biomedical Dispatch Sheet</span>
          </div>
          <h2 className="text-2xl font-extrabold text-white tracking-tight">
            BMMP Maintenance Ticket
          </h2>
          <span className="inline-block px-3 py-1 rounded-lg bg-slate-950/70 border border-slate-700 text-[16px] font-mono text-teal-300 font-bold">
            {ticket.ticket_id}
          </span>
        </div>

        <span
          className={`px-3.5 py-1.5 rounded-full text-[16px] font-extrabold border shadow-sm ${
            ticket.reason === 'NO_VERIFIED_GUIDE'
              ? 'bg-amber-100 text-amber-950 border-amber-400'
              : 'bg-red-100 text-red-950 border-red-400'
          }`}
        >
          {ticket.reason}
        </span>
      </div>

      {/* Single flat dispatch sheet with hairline dividers */}
      <dl className="divide-y divide-slate-200 text-[16px] px-5 sm:px-6">
        <div className="py-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <dt className="font-bold text-slate-500">Logged Date / Time</dt>
            <dd className="text-slate-900 font-semibold mt-0.5">
              {new Date(ticket.created_at).toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="font-bold text-slate-500">Equipment ID</dt>
            <dd className="text-slate-900 font-mono font-extrabold text-lg mt-0.5">
              {ticket.device_id}
            </dd>
          </div>
        </div>

        <div className="py-4">
          <label
            className="block font-bold text-slate-500 mb-1.5"
            htmlFor="ticket-ward-input"
          >
            Ward / PHC Unit
          </label>
          <input
            id="ticket-ward-input"
            type="text"
            value={ticket.ward ?? ''}
            onChange={(e) => onUpdateWard(e.target.value)}
            placeholder="e.g. Ward 2"
            className="w-full min-h-[56px] rounded-xl border border-slate-300 bg-slate-50 focus:bg-white px-4 py-2 text-[18px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>

        <div className="py-4 space-y-2">
          <dt className="font-bold text-slate-500">Reported Symptom</dt>
          <dd className="text-slate-900 font-semibold text-lg leading-snug">
            “{ticket.symptom}”
          </dd>
          {canonicalSymptom && (
            <dd className="text-slate-700 text-[16px]">
              <span className="font-bold text-slate-900">Matched Guide:</span>{' '}
              {canonicalSymptom}
            </dd>
          )}
        </div>

        <div className="py-4">
          <dt className="font-bold text-slate-500 mb-2">Checks Ruled Out</dt>
          {ticket.checks_ruled_out.length === 0 ? (
            <dd className="text-slate-500">None recorded</dd>
          ) : (
            <ul className="space-y-2 text-slate-900">
              {ticket.checks_ruled_out.map((chk) => (
                <li key={chk} className="flex items-start gap-2.5 font-medium">
                  <svg
                    className="w-5 h-5 text-teal-600 shrink-0 mt-0.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.5}
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                  </svg>
                  <span>{chk}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="py-4 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5">
            <dt className="font-bold text-red-900">Suspected Spare Part</dt>
            <dd
              className="text-slate-900 font-extrabold text-xl mt-0.5"
              data-testid="ticket-suspected-part"
            >
              {ticket.suspected_part ?? 'None identified'}
            </dd>
          </div>
          <div>
            <dt className="font-bold text-slate-500">Reporter Language</dt>
            <dd className="text-slate-900 uppercase font-mono font-extrabold text-lg mt-0.5">
              {ticket.reporter_lang}
            </dd>
          </div>
        </div>
      </dl>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-5 sm:px-6 bg-slate-50 border-t border-slate-200">
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-[56px] rounded-xl border border-slate-300 bg-white hover:bg-slate-100 font-bold px-2.5 py-2 text-slate-900 shadow-sm transition-colors whitespace-nowrap"
        >
          {copied ? 'Copied!' : 'Copy text'}
        </button>
        <button
          type="button"
          onClick={handleShare}
          className="min-h-[56px] rounded-xl border border-slate-300 bg-white hover:bg-slate-100 font-bold px-2.5 py-2 text-slate-900 shadow-sm transition-colors whitespace-nowrap"
        >
          Share
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="min-h-[56px] rounded-xl border border-slate-300 bg-white hover:bg-slate-100 font-bold px-2 py-2 text-slate-900 shadow-sm transition-colors whitespace-nowrap"
        >
          Download .txt
        </button>
        <button
          type="button"
          onClick={onNewCase}
          className="min-h-[56px] rounded-xl bg-teal-600 hover:bg-teal-700 font-extrabold px-2.5 py-2 text-white shadow-sm transition-colors whitespace-nowrap"
        >
          New case
        </button>
      </div>
    </div>
  );
}
