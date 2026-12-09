import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  CandlestickChart as ChartIcon,
  History,
  LayoutDashboard,
  Settings,
  UserCheck,
} from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthView } from './components/AuthView';
import { ChartView } from './components/ChartView';
import { DashboardView } from './components/DashboardView';
import { EmergencyStopModal } from './components/EmergencyStopModal';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import type { IndicatorSnapshot, Timeframe, TradingSymbol } from './lib/indicators';
import { apiRequest, getAuthToken, setAuthToken } from './services/api';
import type {
  AuthUser,
  BotSettings,
  DashboardPayload,
  MarketTick,
  NavTab,
} from './types/trading';

const NAV_LABELS: Record<'en' | 'om' | 'ar', Record<NavTab, string>> = {
  en: {
    dashboard: 'Dashboard',
    chart: 'Chart',
    history: 'History',
    analytics: 'Analytics',
    settings: 'Settings',
    account: 'Account',
  },
  om: {
    dashboard: 'Daashboordii',
    chart: 'Chaartii',
    history: 'Seenaa',
    analytics: 'Xiinxala',
    settings: 'Qindaa’ina',
    account: 'Akkaawuntii',
  },
  ar: {
    dashboard: 'لوحة التحكم',
    chart: 'الرسوم البيانية',
    history: 'السجل',
    analytics: 'التحليلات',
    settings: 'الإعدادات',
    account: 'الحساب',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedSymbol, setSelectedSymbol] = useState<TradingSymbol>('XAUUSD');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const playAlertTone = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } catch {
      // Audio playback blocked before interaction
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const data = await apiRequest<DashboardPayload>('/api/dashboard');
      setDashboard(data);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to load dashboard.');
    }
  }, [showToast]);

  // Real-time WebSocket subscription
  useEffect(() => {
    const token = getAuthToken();
    if (!token || !user) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          type: string;
          data: { ticks?: MarketTick[]; signals?: IndicatorSnapshot[]; action?: string };
        };
        if (msg.type === 'market:ticks' || msg.type === 'init') {
          setDashboard((prev) =>
            prev
              ? {
                  ...prev,
                  ticks: msg.data.ticks ?? prev.ticks,
                  signals: msg.data.signals ?? prev.signals,
                }
              : prev
          );
        } else if (msg.type.startsWith('user:') && msg.type.endsWith(':positions')) {
          loadDashboard();
        }
      } catch {
        // ignore invalid WS frame
      }
    };

    const pollTimer = setInterval(() => {
      loadDashboard();
    }, 3000);

    return () => {
      clearInterval(pollTimer);
      ws.close();
    };
  }, [user, loadDashboard]);

  const handleOpenOrder = async (
    symbol: TradingSymbol,
    side: 'BUY' | 'SELL',
    timeframe: Timeframe = '15M',
    lotSize?: number
  ) => {
    setBusyAction('open-order');
    try {
      await apiRequest('/api/trades/open', {
        method: 'POST',
        body: JSON.stringify({ symbol, side, timeframe, lotSize }),
      });
      if (dashboard?.settings.sound_notifications) playAlertTone();
      await loadDashboard();
      showToast('ok', `Executed ${side} ${symbol} order on ${dashboard?.settings.account_mode || 'DEMO'} account.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Order rejected by risk guard.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleClosePosition = async (id: number) => {
    setBusyAction(`close-${id}`);
    try {
      await apiRequest(`/api/trades/${id}/close`, { method: 'POST' });
      if (dashboard?.settings.sound_notifications) playAlertTone();
      await loadDashboard();
      showToast('ok', 'Position closed.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to close position.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCloseAll = async () => {
    setBusyAction('close-all');
    try {
      const res = await apiRequest<{ closedCount: number }>('/api/trades/close-all', {
        method: 'POST',
      });
      await loadDashboard();
      showToast('ok', `Closed ${res.closedCount} open position(s).`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to close all positions.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleAutoTrading = async () => {
    if (!dashboard) return;
    setBusyAction('toggle-auto');
    try {
      const next = dashboard.settings.auto_trading_enabled ? 0 : 1;
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          account_mode: dashboard.settings.account_mode,
          real_trading_confirmed: Boolean(dashboard.settings.real_trading_confirmed),
          auto_trading_enabled: Boolean(next),
        }),
      });
      await loadDashboard();
      showToast('ok', next ? 'AI Auto-Trading enabled.' : 'AI Auto-Trading paused.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to update AI status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSettings = async (updated: Partial<BotSettings>) => {
    await apiRequest('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(updated),
    });
    await loadDashboard();
    showToast('ok', 'Settings saved.');
  };

  const handleEmergencyStop = async (closeAll: boolean) => {
    setBusyAction('emergency');
    try {
      const res = await apiRequest<{ closedCount: number }>('/api/emergency-stop', {
        method: 'POST',
        body: JSON.stringify({ closeAll }),
      });
      if (dashboard?.settings.sound_notifications) playAlertTone();
      await loadDashboard();
      setEmergencyModalOpen(false);
      showToast(
        'err',
        `EMERGENCY STOP activated${closeAll ? ` (${res.closedCount} positions closed)` : ''}.`
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Emergency stop failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResumeFromEmergency = async () => {
    setBusyAction('resume');
    try {
      await apiRequest('/api/emergency-resume', { method: 'POST' });
      await loadDashboard();
      showToast('ok', 'Emergency STOP cleared. Bot ready.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to clear emergency stop.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAuthenticated = async (token: string, nextUser: AuthUser, initialEaKey?: string) => {
    setAuthToken(token);
    setUser(nextUser);
    await loadDashboard();
    setActiveTab('dashboard');
    showToast(
      'ok',
      initialEaKey
        ? `Account created! Copy your MT5 EA Key in Settings: ${initialEaKey.slice(0, 16)}...`
        : `Welcome back, ${nextUser.fullName}`
    );
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setDashboard(null);
    setWsConnected(false);
    showToast('ok', 'Signed out. Please register or login to access Anwar ai bot 🤖.');
  };

  const lang = dashboard?.settings.language || 'en';
  const labels = NAV_LABELS[lang] || NAV_LABELS.en;
  const isEmergency = Boolean(dashboard?.settings.emergency_stop_active);

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: labels.dashboard, icon: <LayoutDashboard className="w-5 h-5" /> },
    { id: 'chart', label: labels.chart, icon: <ChartIcon className="w-5 h-5" /> },
    { id: 'history', label: labels.history, icon: <History className="w-5 h-5" /> },
    { id: 'analytics', label: labels.analytics, icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'settings', label: labels.settings, icon: <Settings className="w-5 h-5" /> },
    { id: 'account', label: labels.account, icon: <UserCheck className="w-5 h-5" /> },
  ];

  if (!user) {
    return (
      <div className="min-h-screen bg-[#060A14] text-slate-100 flex flex-col">
        <header className="h-16 px-4 lg:px-8 border-b border-slate-800/80 bg-[#080D1A] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/anwar_gold_crown_logo_1796785315262.jpg"
              alt="Anwar ai bot 🤖 Gold Crown"
              className="w-9 h-9 rounded-lg object-cover border border-amber-500/40 shrink-0"
              referrerPolicy="no-referrer"
            />
            <div>
              <div className="text-sm font-bold tracking-tight text-amber-300 font-display">
                Anwar ai bot 🤖
              </div>
              <div className="text-[11px] text-slate-400">Exness MT5 AI Automated Trading</div>
            </div>
          </div>
          <span className="text-xs font-medium text-blue-400">Registration Required</span>
        </header>

        {toast && (
          <div className="fixed top-20 right-4 z-40 max-w-sm px-4 py-3 rounded-xl border text-xs font-medium shadow-xl bg-[#0B1120] border-slate-700 text-slate-100">
            <span className={toast.type === 'err' ? 'text-red-400' : 'text-emerald-400'}>
              {toast.type === 'err' ? 'Alert: ' : 'Confirmed: '}
            </span>
            {toast.text}
          </div>
        )}

        <main className="flex-1 flex items-center justify-center p-4 lg:p-8">
          <div className="w-full max-w-4xl">
            <AuthView
              currentUser={null}
              onAuthenticated={handleAuthenticated}
              onLogout={handleLogout}
            />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060A14] text-slate-100 flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-[#080D1A] border-r border-slate-800/80 z-30">
        <div className="h-16 px-4 flex items-center gap-3 border-b border-slate-800/80">
          <img
            src="/src/assets/images/anwar_gold_crown_logo_1796785315262.jpg"
            alt="Anwar ai bot 🤖 Gold Crown"
            className="w-9 h-9 rounded-lg object-cover border border-amber-500/40 shrink-0"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-amber-300 truncate font-display">
              Anwar ai bot 🤖
            </div>
            <div className="text-[11px] text-slate-400 truncate">MT5 Auto Trading</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/15 text-blue-400 border border-blue-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          {dashboard && (
            <div className="text-xs space-y-1">
              <div className="flex items-center justify-between text-slate-400">
                <span>MT5 Bridge</span>
                <span className={dashboard.account.is_connected ? 'text-emerald-400 font-semibold' : 'text-amber-400'}>
                  {dashboard.account.is_connected ? 'CONNECTED' : 'STANDBY'}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 truncate">
                {dashboard.account.account_number} · {dashboard.settings.account_mode}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top Workspace Header (Single-line compact bar <= 56px on mobile) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 px-4 lg:px-6 bg-[#080D1A]/95 backdrop-blur-md border-b border-slate-800/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/src/assets/images/anwar_gold_crown_logo_1796785315262.jpg"
              alt="ANWAR AI Crown"
              className="w-8 h-8 rounded-lg object-cover border border-amber-500/40 lg:hidden shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <h1 className="text-sm lg:text-base font-bold text-slate-100 truncate">
                {labels[activeTab]}
              </h1>
              <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Activity className={`w-3 h-3 ${wsConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
                  {wsConnected ? 'Live Stream' : 'Connecting'}
                </span>
                <span>·</span>
                <span className={dashboard?.settings.account_mode === 'REAL' ? 'text-amber-400 font-semibold' : 'text-blue-400'}>
                  {dashboard?.settings.account_mode || 'DEMO'}
                </span>
                <span>·</span>
                <span className="truncate">{user?.email || 'Exness Demo'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isEmergency ? (
              <button
                type="button"
                disabled={busyAction === 'resume'}
                onClick={handleResumeFromEmergency}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap transition-colors"
              >
                Clear Emergency STOP
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setEmergencyModalOpen(true)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs inline-flex items-center gap-2 whitespace-nowrap shadow-lg shadow-red-950/50 transition-colors"
              >
                <AlertOctagon className="w-4 h-4" />
                <span>EMERGENCY STOP</span>
              </button>
            )}
          </div>
        </header>

        {/* Toast Notification */}
        {toast && (
          <div className="fixed top-16 right-4 z-40 max-w-sm px-4 py-3 rounded-xl border text-xs font-medium shadow-xl bg-[#0B1120] border-slate-700 text-slate-100">
            <span className={toast.type === 'err' ? 'text-red-400' : 'text-emerald-400'}>
              {toast.type === 'err' ? 'Alert: ' : 'Confirmed: '}
            </span>
            {toast.text}
          </div>
        )}

        {/* Active Page Viewport (pb-20 on mobile for bottom nav clearance) */}
        <main className="flex-1 p-4 lg:p-6 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {!dashboard ? (
            <div className="p-12 rounded-xl bg-[#0B1120] border border-slate-800/80 text-center text-sm text-slate-400">
              Initializing Anwar ai bot 🤖 workspace...
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  data={dashboard}
                  onSelectSymbolChart={(sym) => {
                    setSelectedSymbol(sym);
                    setActiveTab('chart');
                  }}
                  onNavigate={(tab) => setActiveTab(tab)}
                  onExecuteSignal={(sym, side) => handleOpenOrder(sym, side, '15M')}
                  onClosePosition={handleClosePosition}
                  onCloseAllPositions={handleCloseAll}
                  onToggleAutoTrading={handleToggleAutoTrading}
                  busyAction={busyAction}
                />
              )}

              {activeTab === 'chart' && (
                <ChartView
                  selectedSymbol={selectedSymbol}
                  onSymbolChange={setSelectedSymbol}
                  ticks={dashboard.ticks}
                  settings={dashboard.settings}
                  equity={dashboard.metrics.equity}
                  onExecuteOrder={handleOpenOrder}
                  busyAction={busyAction}
                />
              )}

              {activeTab === 'history' && <HistoryView />}

              {activeTab === 'analytics' && <AnalyticsView />}

              {activeTab === 'settings' && (
                <SettingsView
                  settings={dashboard.settings}
                  account={dashboard.account}
                  onSaveSettings={handleSaveSettings}
                  onRefreshDashboard={loadDashboard}
                  onPlayTestSound={playAlertTone}
                />
              )}

              {activeTab === 'account' && (
                <AuthView
                  currentUser={user}
                  onAuthenticated={handleAuthenticated}
                  onLogout={handleLogout}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Compact 56px height, keeping total sticky <= 15% of mobile viewport) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-[#080D1A]/95 backdrop-blur-md border-t border-slate-800/80 grid grid-cols-6 items-center">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-blue-400' : 'text-slate-400'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[54px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <EmergencyStopModal
        open={emergencyModalOpen}
        openCount={dashboard?.openPositions.length ?? 0}
        isStopping={busyAction === 'emergency'}
        onClose={() => setEmergencyModalOpen(false)}
        onConfirmStop={handleEmergencyStop}
      />
    </div>
  );
}
