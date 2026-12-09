import React, { useState } from 'react';
import { Check, Copy, Download, KeyRound, RefreshCw, ShieldCheck, Volume2 } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { BotSettings, Mt5Account } from '../types/trading';

interface SettingsViewProps {
  settings: BotSettings;
  account: Mt5Account;
  onSaveSettings: (updated: Partial<BotSettings>) => Promise<void>;
  onRefreshDashboard: () => Promise<void>;
  onPlayTestSound: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  account,
  onSaveSettings,
  onRefreshDashboard,
  onPlayTestSound,
}) => {
  const [form, setForm] = useState<BotSettings>(settings);
  const [sessions, setSessions] = useState<{ tokyo: boolean; london: boolean; newYork: boolean }>(() => {
    try {
      return JSON.parse(settings.trading_sessions);
    } catch {
      return { tokyo: true, london: true, newYork: true };
    }
  });
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [brokerServer, setBrokerServer] = useState(account.broker_server);
  const [accountNumber, setAccountNumber] = useState(account.account_number);
  const [generatedEaKey, setGeneratedEaKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ filename: string; content: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    setErrorMessage(null);
    try {
      await onSaveSettings({
        ...form,
        trading_sessions: JSON.stringify(sessions),
      });
      setSaveMessage('All trading, risk, and MT5 execution settings saved.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setSaving(false);
    }
  };

  const rotateEaKey = async () => {
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ apiKey: string }>('/api/mt5/rotate-key', {
        method: 'POST',
        body: JSON.stringify({ brokerServer, accountNumber }),
      });
      setGeneratedEaKey(res.apiKey);
      await onRefreshDashboard();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to generate MT5 EA key.');
    }
  };

  const verifyMt5Bridge = async () => {
    try {
      await apiRequest('/api/mt5/verify-bridge', { method: 'POST' });
      await onRefreshDashboard();
      setSaveMessage('Exness MT5 bridge verified and ready for live EA sync.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Bridge check failed.');
    }
  };

  const loadDeliverable = async (type: 'mq5' | 'flutter_main' | 'schema' | 'workflow' | 'setup') => {
    try {
      const res = await apiRequest<{ filename: string; content: string }>(`/api/deliverables/${type}`);
      setPreviewDoc(res);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load source file.');
    }
  };

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="space-y-6">
        {saveMessage && (
          <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200">
            {saveMessage}
          </div>
        )}
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200">
            {errorMessage}
          </div>
        )}

        {/* Section 1: Account Mode (Demo / Real Safety Lock) */}
        <section className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Account Execution Mode</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-money trading remains disabled until explicitly confirmed by the account owner. Always validate on Exness DEMO first.
              </p>
            </div>

            <div className="flex items-center p-1 rounded-lg bg-slate-900 border border-slate-800 self-start">
              <button
                type="button"
                onClick={() => setForm({ ...form, account_mode: 'DEMO', real_trading_confirmed: 0 })}
                className={`min-h-[38px] px-4 py-1.5 rounded text-xs font-semibold transition-colors ${
                  form.account_mode === 'DEMO'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                DEMO Account
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, account_mode: 'REAL' })}
                className={`min-h-[38px] px-4 py-1.5 rounded text-xs font-semibold transition-colors ${
                  form.account_mode === 'REAL'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                REAL Account
              </button>
            </div>
          </div>

          {form.account_mode === 'REAL' && (
            <label className="flex items-start gap-3 p-3.5 rounded-lg bg-amber-950/30 border border-amber-500/40 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.real_trading_confirmed)}
                onChange={(e) => setForm({ ...form, real_trading_confirmed: e.target.checked ? 1 : 0 })}
                className="mt-0.5 w-4 h-4 accent-amber-500"
              />
              <span className="text-xs text-amber-200 leading-relaxed">
                I am the account owner and explicitly authorize live capital execution on my connected Exness MT5 Real account after completing demo forward testing.
              </span>
            </label>
          )}
        </section>

        {/* Section 2: Risk Management & Lot Sizing */}
        <section className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Risk Management &amp; Position Sizing</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1.5">Risk Per Trade (%)</label>
              <input
                type="number"
                min={0.1}
                max={5}
                step={0.1}
                value={form.risk_percent}
                onChange={(e) => setForm({ ...form, risk_percent: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5">Lot Sizing Mode</label>
              <select
                value={form.auto_lot_size ? 'AUTO' : 'FIXED'}
                onChange={(e) => setForm({ ...form, auto_lot_size: e.target.value === 'AUTO' ? 1 : 0 })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
              >
                <option value="AUTO">Automatic (Equity &amp; Risk %)</option>
                <option value="FIXED">Fixed Lot Size</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5">Fixed Lot Size (when Fixed)</label>
              <input
                type="number"
                min={0.01}
                max={20}
                step={0.01}
                disabled={Boolean(form.auto_lot_size)}
                value={form.fixed_lot_size}
                onChange={(e) => setForm({ ...form, fixed_lot_size: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100 disabled:opacity-45"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5">Max Open Positions (Max 10)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={form.max_open_trades}
                onChange={(e) => setForm({ ...form, max_open_trades: Math.min(10, Math.max(1, Number(e.target.value))) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5">Max Daily Loss (USD)</label>
              <input
                type="number"
                min={10}
                max={50000}
                value={form.max_daily_loss_usd}
                onChange={(e) => setForm({ ...form, max_daily_loss_usd: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5">Max Account Drawdown (%)</label>
              <input
                type="number"
                min={1}
                max={50}
                step={0.5}
                value={form.max_drawdown_pct}
                onChange={(e) => setForm({ ...form, max_drawdown_pct: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5">Max Spread Filter (Points)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={form.max_spread_points}
                onChange={(e) => setForm({ ...form, max_spread_points: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5">Daily Trading Limit</label>
              <input
                type="number"
                min={1}
                max={200}
                value={form.daily_trade_limit}
                onChange={(e) => setForm({ ...form, daily_trade_limit: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5">Consecutive-Loss Pause Limit</label>
              <input
                type="number"
                min={1}
                max={15}
                value={form.max_consecutive_losses}
                onChange={(e) => setForm({ ...form, max_consecutive_losses: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>
          </div>
        </section>

        {/* Section 3: SL / TP / Break-even / Trailing Stop */}
        <section className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Position Exit &amp; Protection Rules</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1.5">Stop Loss (Pips)</label>
              <input
                type="number"
                min={5}
                max={500}
                value={form.sl_pips}
                onChange={(e) => setForm({ ...form, sl_pips: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1.5">Take Profit (Pips)</label>
              <input
                type="number"
                min={5}
                max={1500}
                value={form.tp_pips}
                onChange={(e) => setForm({ ...form, tp_pips: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1.5">Max Holding Duration (Minutes)</label>
              <input
                type="number"
                min={15}
                max={2880}
                value={form.max_holding_minutes}
                onChange={(e) => setForm({ ...form, max_holding_minutes: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
              />
            </div>

            <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-200">Automatic Break-Even</span>
                <input
                  type="checkbox"
                  checked={Boolean(form.break_even_enabled)}
                  onChange={(e) => setForm({ ...form, break_even_enabled: e.target.checked ? 1 : 0 })}
                  className="w-4 h-4 accent-blue-500"
                />
              </label>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Trigger Distance (Pips)</label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={form.break_even_trigger_pips}
                  onChange={(e) => setForm({ ...form, break_even_trigger_pips: Number(e.target.value) })}
                  className="w-full min-h-[38px] px-2.5 rounded bg-slate-950 border border-slate-700 font-mono text-slate-100"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-200">Trailing Stop Loss</span>
                <input
                  type="checkbox"
                  checked={Boolean(form.trailing_stop_enabled)}
                  onChange={(e) => setForm({ ...form, trailing_stop_enabled: e.target.checked ? 1 : 0 })}
                  className="w-4 h-4 accent-blue-500"
                />
              </label>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Trailing Step (Pips)</label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={form.trailing_stop_pips}
                  onChange={(e) => setForm({ ...form, trailing_stop_pips: Number(e.target.value) })}
                  className="w-full min-h-[38px] px-2.5 rounded bg-slate-950 border border-slate-700 font-mono text-slate-100"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Trading Sessions, News Filter, Sound & Language */}
        <section className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Sessions, Filters &amp; Preferences</h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2.5">
              <div className="font-medium text-slate-200">Active Trading Sessions (UTC)</div>
              <label className="flex items-center justify-between cursor-pointer text-slate-300">
                <span>Tokyo Session (00:00–09:00)</span>
                <input
                  type="checkbox"
                  checked={sessions.tokyo}
                  onChange={(e) => setSessions({ ...sessions, tokyo: e.target.checked })}
                  className="w-4 h-4 accent-blue-500"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-slate-300">
                <span>London Session (07:00–16:00)</span>
                <input
                  type="checkbox"
                  checked={sessions.london}
                  onChange={(e) => setSessions({ ...sessions, london: e.target.checked })}
                  className="w-4 h-4 accent-blue-500"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-slate-300">
                <span>New York Session (12:00–21:00)</span>
                <input
                  type="checkbox"
                  checked={sessions.newYork}
                  onChange={(e) => setSessions({ ...sessions, newYork: e.target.checked })}
                  className="w-4 h-4 accent-blue-500"
                />
              </label>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-3">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-200">High-Impact News Filter</span>
                <input
                  type="checkbox"
                  checked={Boolean(form.news_filter_enabled)}
                  onChange={(e) => setForm({ ...form, news_filter_enabled: e.target.checked ? 1 : 0 })}
                  className="w-4 h-4 accent-blue-500"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-200">Sound Notifications</span>
                <input
                  type="checkbox"
                  checked={Boolean(form.sound_notifications)}
                  onChange={(e) => setForm({ ...form, sound_notifications: e.target.checked ? 1 : 0 })}
                  className="w-4 h-4 accent-blue-500"
                />
              </label>
              <button
                type="button"
                onClick={onPlayTestSound}
                className="w-full min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Test Alert Tone
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
              <label className="block font-medium text-slate-200">Interface Language</label>
              <select
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value as 'en' | 'om' | 'ar' })}
                className="w-full min-h-[42px] px-3 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
              >
                <option value="en">English (Global)</option>
                <option value="om">Afaan Oromoo</option>
                <option value="ar">العربية (Arabic)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {saving ? 'Saving Configuration...' : 'Save Bot Settings'}
            </button>
          </div>
        </section>
      </form>

      {/* Section 5: Exness MT5 Expert Advisor Bridge & Complete Source Code Deliverables */}
      <section className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Exness MT5 Expert Advisor Connection &amp; Android APK Package
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Connect your Exness MT5 terminal using an encrypted EA API key. The EA runs independently on your VPS or MT5 host even when your Android app is closed.
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-mono font-semibold whitespace-nowrap ${
              account.is_connected ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {account.is_connected ? 'BRIDGE READY' : 'WAITING FOR EA'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-slate-400 mb-1.5">Exness Broker Server</label>
            <input
              type="text"
              value={brokerServer}
              onChange={(e) => setBrokerServer(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1.5">MT5 Account Login</label>
            <input
              type="text"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1.5">Active EA Key Prefix</label>
            <div className="min-h-[42px] px-3 flex items-center rounded-lg bg-slate-900 border border-slate-800 font-mono text-slate-300">
              {account.api_key_prefix}••••••••••••
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={rotateEaKey}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Generate New MT5 EA API Key
          </button>
          <button
            type="button"
            onClick={verifyMt5Bridge}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium inline-flex items-center gap-2 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Verify Bridge Connection
          </button>
        </div>

        {generatedEaKey && (
          <div className="p-4 rounded-xl bg-slate-900 border border-amber-500/40 space-y-2">
            <div className="text-xs font-semibold text-amber-300">
              Copy this API Key into your AnwarAITradingBot.mq5 EA Inputs (shown once):
            </div>
            <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-950 font-mono text-xs text-slate-100 break-all">
              <span>{generatedEaKey}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(generatedEaKey);
                  setCopiedKey(true);
                  setTimeout(() => setCopiedKey(false), 2000);
                }}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0 inline-flex items-center gap-1.5"
              >
                {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        {/* Deliverable Source Code Exports */}
        <div className="pt-3 border-t border-slate-800/80 space-y-3">
          <div className="text-xs font-medium text-slate-300">
            Complete System Source Files (Inspect &amp; Download)
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'mq5' as const, label: 'MT5 EA (.mq5)' },
              { id: 'flutter_main' as const, label: 'Flutter Android (main.dart)' },
              { id: 'schema' as const, label: 'Database Schema (.sql)' },
              { id: 'workflow' as const, label: 'GitHub Actions APK (.yml)' },
              { id: 'setup' as const, label: 'Installation Guide (.md)' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => loadDeliverable(item.id)}
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-blue-500 text-xs font-medium text-slate-200 transition-colors"
              >
                {item.label}
              </button>
            ))}
          </div>

          {previewDoc && (
            <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800">
                <span className="text-xs font-mono text-amber-300">{previewDoc.filename}</span>
                <button
                  type="button"
                  onClick={() => downloadFile(previewDoc.filename, previewDoc.content)}
                  className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
              <pre className="p-4 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-80 leading-relaxed">
                {previewDoc.content}
              </pre>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
