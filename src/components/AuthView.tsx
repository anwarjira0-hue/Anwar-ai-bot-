import React, { useState } from 'react';
import { KeyRound, Lock, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { AuthUser } from '../types/trading';

interface AuthViewProps {
  currentUser: AuthUser | null;
  onAuthenticated: (token: string, user: AuthUser, initialEaKey?: string) => void;
  onLogout: () => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

export const AuthView: React.FC<AuthViewProps> = ({
  currentUser,
  onAuthenticated,
  onLogout,
}) => {
  const [mode, setMode] = useState<AuthMode>('register');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [demoCodeNotice, setDemoCodeNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      if (mode === 'register') {
        const res = await apiRequest<{ token: string; user: AuthUser; initialEaKey?: string }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({ fullName, email, password, confirmPassword }),
          }
        );
        onAuthenticated(res.token, res.user, res.initialEaKey);
        setSuccess('Trader account created in Exness DEMO mode.');
      } else if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onAuthenticated(res.token, res.user);
        setSuccess('Signed in securely.');
      } else if (mode === 'forgot') {
        if (resetStep === 'request') {
          const res = await apiRequest<{ message: string; demoResetCode?: string }>(
            '/api/auth/forgot-password',
            {
              method: 'POST',
              body: JSON.stringify({ email }),
            }
          );
          setSuccess(res.message);
          if (res.demoResetCode) {
            setDemoCodeNotice(res.demoResetCode);
          }
          setResetStep('confirm');
        } else {
          const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({
              email,
              resetCode,
              newPassword: password,
              confirmPassword,
            }),
          });
          setSuccess(res.message);
          setMode('login');
          setResetStep('request');
          setDemoCodeNotice(null);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Account Status & Security Architecture */}
      <div className="lg:col-span-5 p-6 rounded-2xl bg-[#0B1120] border border-slate-800/80 space-y-5">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/anwar_gold_crown_logo_1796785315262.jpg"
            alt="Anwar ai bot 🤖 Crown Logo"
            className="w-12 h-12 rounded-xl object-cover border border-amber-500/40"
            referrerPolicy="no-referrer"
          />
          <div>
            <h2 className="text-base font-bold text-slate-100">Anwar ai bot 🤖</h2>
            <p className="text-xs text-slate-400">Encrypted scrypt authentication</p>
          </div>
        </div>

        {currentUser && (
          <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2 text-xs">
            <div className="text-slate-400">Active Session</div>
            <div className="text-sm font-semibold text-slate-100">{currentUser.fullName}</div>
            <div className="font-mono text-blue-400">{currentUser.email}</div>
            <button
              type="button"
              onClick={onLogout}
              className="mt-2 w-full min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors"
            >
              Sign Out / Switch Account
            </button>
          </div>
        )}

        <div className="space-y-3 text-xs text-slate-400 leading-relaxed">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>Passwords are salted and hashed with cryptographic scrypt on the backend—never stored in plain text.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <KeyRound className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>Each trader receives an isolated Exness MT5 Expert Advisor API key and Demo safety lock.</span>
          </div>
        </div>
      </div>

      {/* Right: Registration / Login / Forgot Password Form */}
      <div className="lg:col-span-7 p-6 rounded-2xl bg-[#0B1120] border border-slate-800/80 space-y-5">
        <div className="flex items-center p-1 rounded-xl bg-slate-900 border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
              setSuccess(null);
            }}
            className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
              mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
              setSuccess(null);
            }}
            className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
              mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('forgot');
              setResetStep('request');
              setError(null);
              setSuccess(null);
            }}
            className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
              mode === 'forgot' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Forgot Password
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-950/60 border border-red-500/40 text-xs text-red-200">
            {error}
          </div>
        )}
        {success && (
          <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200">
            {success}
          </div>
        )}
        {demoCodeNotice && (
          <div className="p-3 rounded-lg bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 font-mono">
            Verification Code: <strong>{demoCodeNotice}</strong>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Full Name</label>
              <div className="relative">
                <UserPlus className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Anwar Trader"
                  className="w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="trader@example.com"
                className="w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {mode === 'forgot' && resetStep === 'confirm' && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">6-Digit Reset Code</label>
              <input
                type="text"
                required
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
                placeholder="123456"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-900 border border-slate-700 font-mono text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          )}

          {(mode !== 'forgot' || resetStep === 'confirm') && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                {mode === 'forgot' ? 'New Password (8+ chars)' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          )}

          {(mode === 'register' || (mode === 'forgot' && resetStep === 'confirm')) && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Confirm Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
          >
            {loading
              ? 'Processing...'
              : mode === 'register'
                ? 'Create Account'
                : mode === 'login'
                  ? 'Sign In'
                  : resetStep === 'request'
                    ? 'Send Reset Verification Code'
                    : 'Reset Password'}
          </button>
        </form>
      </div>
    </div>
  );
};
