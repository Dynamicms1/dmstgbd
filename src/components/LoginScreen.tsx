import React, { useState } from 'react';
import {
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { DMS_LOGIN_HERO_URL, DMS_LOGO_URL } from '../constants/accounts';
import { resolveLoginEmail } from '../services/userManagementService';
import { ShieldCheck, Lock, Mail, ArrowRight } from 'lucide-react';

export function LoginScreen() {
  const [mode, setMode] = useState<'google' | 'email' | 'reset'>('google');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const handleGoogleLogin = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setMessage({ type: 'error', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const loginEmail = await resolveLoginEmail(email);
      await signInWithEmailAndPassword(auth, loginEmail, password);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Login failed.';
      if (msg.includes('operation-not-allowed') || msg.includes('configuration-not-found')) {
        setMessage({
          type: 'info',
          text: 'Email/Password sign-in is not yet enabled in your Firebase Console. Please use Google Sign-In above, or enable Email/Password under Firebase Console → Authentication → Sign-in method.',
        });
      } else {
        setMessage({ type: 'error', text: msg });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setMessage({ type: 'info', text: 'Password reset link sent to your email address.' });
    } catch (err: unknown) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Reset request failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-white dark:bg-slate-950">
      {/* Left Visual Brand Column */}
      <div className="hidden lg:flex lg:col-span-7 relative overflow-hidden bg-[#0B2545]">
        <img
          src={DMS_LOGIN_HERO_URL}
          alt="Dynamic Medical Service diagnostic laboratory"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B2545]/95 via-[#0B2545]/60 to-[#0B2545]/30" />
        <div className="relative z-10 flex flex-col justify-between p-12 text-white w-full">
          <div className="flex items-center gap-3">
            <img
              src={DMS_LOGO_URL}
              alt="DMS emblem"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-lg bg-white p-1 object-contain"
            />
            <span className="text-lg font-semibold tracking-tight">Dynamic Medical Service</span>
          </div>

          <div className="max-w-xl space-y-4">
            <h1 className="text-3xl xl:text-4xl font-bold leading-tight text-balance">
              Integrated ERP, Inventory &amp; Double-Entry Accounting
            </h1>
            <p className="text-sm xl:text-base text-slate-200 leading-relaxed">
              Manage diagnostic reagents, batch expiry, medical machinery warranties, POS invoicing, A4 &amp; 80mm money receipts, and real-time general ledger accounting in BDT.
            </p>
            <div className="pt-4 border-t border-white/20 text-xs text-slate-200 space-y-1">
              <p className="font-bengali text-sm">টাঙ্গাইল মেডিকেল কলেজ রোড, সাবালিয়া, টাঙ্গাইল</p>
              <p className="tabular-nums">01712344467 · 01776-655009 · https://dynamicms.vercel.app/</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3 lg:hidden pb-2 border-b border-slate-200 dark:border-slate-800">
            <img src={DMS_LOGO_URL} alt="DMS Logo" referrerPolicy="no-referrer" className="w-10 h-10 rounded-lg border border-slate-200 p-0.5 object-contain bg-white" />
            <div>
              <div className="font-bold text-[#0B2545] dark:text-white">Dynamic Medical Service</div>
              <div className="text-xs text-slate-500 font-bengali">টাঙ্গাইল মেডিকেল কলেজ রোড</div>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Sign in to DMS ERP
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Authorized staff access backed by Cloud Firestore security rules.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg text-xs">
            <button
              onClick={() => { setMode('google'); setMessage(null); }}
              className={`flex-1 py-2 rounded-md font-medium transition-colors cursor-pointer ${
                mode === 'google' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Google Account
            </button>
            <button
              onClick={() => { setMode('email'); setMessage(null); }}
              className={`flex-1 py-2 rounded-md font-medium transition-colors cursor-pointer ${
                mode === 'email' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Email &amp; Password
            </button>
          </div>

          {message && (
            <div
              className={`p-3 rounded-lg text-xs border ${
                message.type === 'error'
                  ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900'
                  : 'bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 border-teal-200 dark:border-teal-900'
              }`}
            >
              {message.text}
            </div>
          )}

          {mode === 'google' && (
            <div className="space-y-4">
              <button
                onClick={handleGoogleLogin}
                disabled={busy}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-[#0B2545] hover:bg-[#133B6B] text-white text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-teal-300" />
                {busy ? 'Connecting...' : 'Continue with Google'}
                <ArrowRight className="w-4 h-4 ml-auto" />
              </button>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Super Admin (<span className="font-mono text-slate-700 dark:text-slate-300">dmesbd1@gmail.com</span>) receives full system access automatically upon verified sign-in. New staff accounts start as Viewer until assigned a role by Super Admin.
              </p>
            </div>
          )}

          {mode === 'email' && (
            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email / User ID / Username</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="EMP-2026-0003 / rahim / name@company.com"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => { setMode('reset'); setMessage(null); }}
                  className="text-[#0D9488] hover:underline font-medium cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-lg bg-[#0B2545] hover:bg-[#133B6B] text-white text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Account Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {busy ? 'Sending...' : 'Send Reset Link'}
              </button>
              <button
                type="button"
                onClick={() => setMode('email')}
                className="w-full py-2 text-xs text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
              >
                Back to Email Sign-In
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
