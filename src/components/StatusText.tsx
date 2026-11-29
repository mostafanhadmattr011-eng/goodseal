import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';

export function StatusText({ value }: { value: string }) {
  const norm = (value || '').trim().toLowerCase();

  if (
    ['approved', 'pass', 'closed', 'valid', 'released', 'completed', 'current approved', 'ready', 'ok'].includes(norm)
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{value}</span>
      </span>
    );
  }

  if (
    ['fail', 'rejected', 'overdue', 'on hold', 'scrapped', 'expired', 'action required', 'not comply'].includes(norm)
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{value}</span>
      </span>
    );
  }

  if (
    [
      'pending',
      'pending approval',
      'pending verification',
      'under investigation',
      'action in progress',
      'due soon',
      'conditional',
      'awaiting feedback',
      'dispatched',
      'open',
      'in progress',
    ].includes(norm)
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{value}</span>
      </span>
    );
  }

  if (['obsolete', 'superseded'].includes(norm)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 line-through whitespace-nowrap">
        <span>{value}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0 text-slate-400" />
      <span>{value}</span>
    </span>
  );
}
