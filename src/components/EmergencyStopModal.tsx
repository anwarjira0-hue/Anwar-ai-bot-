import React from 'react';
import { AlertOctagon, X } from 'lucide-react';

interface EmergencyStopModalProps {
  open: boolean;
  openCount: number;
  isStopping: boolean;
  onClose: () => void;
  onConfirmStop: (closeAll: boolean) => Promise<void>;
}

export const EmergencyStopModal: React.FC<EmergencyStopModalProps> = ({
  open,
  openCount,
  isStopping,
  onClose,
  onConfirmStop,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-[#0B1120] border border-red-500/40 p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center shrink-0">
              <AlertOctagon className="w-6 h-6 text-red-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">Emergency STOP</h2>
              <p className="text-xs text-slate-400">Immediate halt &amp; MT5 EA dispatch</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          Activating Emergency STOP will immediately disable automated trading, block new entries, and transmit an{' '}
          <span className="font-mono text-red-300">EMERGENCY_STOP</span> command to your connected Exness MT5 Expert Advisor.
        </p>

        <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 text-xs text-slate-300">
          Currently open positions: <strong className="font-mono text-amber-300">{openCount}</strong>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isStopping}
            onClick={() => onConfirmStop(true)}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
          >
            Stop Bot &amp; Close All Open Positions ({openCount})
          </button>
          <button
            type="button"
            disabled={isStopping}
            onClick={() => onConfirmStop(false)}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-red-950/60 hover:bg-red-900/60 border border-red-500/40 text-red-200 font-medium text-sm transition-colors"
          >
            Stop New Trades Only (Keep Open Positions)
          </button>
          <button
            type="button"
            disabled={isStopping}
            onClick={onClose}
            className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-sm transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
