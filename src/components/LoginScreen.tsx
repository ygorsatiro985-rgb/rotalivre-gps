import React, { useState } from 'react';
import { Cloud, MapPin, Mic, Navigation, ShieldCheck } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { getVehicleDataUri } from '../lib/vehicleIcons';

interface LoginScreenProps {
  darkMode: boolean;
  onSkipToLocal: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ darkMode, onSkipToLocal }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Login cancelado. Toque novamente quando quiser entrar.');
      } else if (code === 'auth/popup-blocked') {
        setError('O navegador bloqueou a janela de login. Libere pop-ups para este site e tente de novo.');
      } else if (code === 'auth/network-request-failed') {
        setError('Sem conexão com a internet. Use o modo local offline ou conecte-se para entrar.');
      } else {
        setError('Não foi possível entrar com o Google agora. Tente novamente ou use o modo local.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`h-dvh w-full overflow-y-auto overflow-x-hidden overscroll-y-contain custom-scroll relative ${
        darkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-900 text-white'
      }`}
    >
      {/* Subtle geometric highway backdrop — fixed so it fills cleanly while scrolling */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 18%, rgba(37,99,235,0.55), transparent 46%), radial-gradient(circle at 82% 76%, rgba(16,185,129,0.35), transparent 42%), linear-gradient(rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.08) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 44px 44px, 44px 44px',
        }}
      />

      <div className="min-h-full w-full flex flex-col justify-between relative z-10">
        {/* Top brand bar */}
        <header className="px-6 pt-6 sm:pt-8 pt-safe flex items-center justify-between max-w-md w-full mx-auto shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center shadow-lg">
              <Navigation className="w-5 h-5 text-white" />
            </div>
            <span className="font-display text-2xl font-bold tracking-tight text-white">
              RotaLivre
            </span>
          </div>
          <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-400">
            GPS Brasil
          </span>
        </header>

        {/* Main focal card */}
        <main className="flex-1 flex flex-col justify-center px-6 py-6 sm:py-8 max-w-md w-full mx-auto">
          <div className="mb-6 sm:mb-8 flex flex-col items-start">
            <div className="mb-4 sm:mb-5 w-14 h-14 sm:w-16 sm:h-16 rounded-3xl bg-white/10 border border-white/15 backdrop-blur-md flex items-center justify-center shadow-xl">
              <img
                src={getVehicleDataUri('carro', 48)}
                alt="Veículo RotaLivre"
                className="w-10 h-10 sm:w-12 sm:h-12 object-contain"
              />
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-white">
              Dirija seguro, online ou offline.
            </h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Entre com sua conta Google para sincronizar favoritos (Casa e Trabalho), histórico de viagens e preferências do seu veículo.
            </p>
          </div>

          {/* Concise feature list */}
          <div className="grid grid-cols-2 gap-2.5 mb-6 sm:mb-8 text-xs text-slate-200">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Radares e semáforos</span>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3 flex items-center gap-2">
              <Mic className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Copiloto por voz</span>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3 flex items-center gap-2">
              <Cloud className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Backup na nuvem</span>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Mapas offline reais</span>
            </div>
          </div>

          {/* Auth actions */}
          <div className="space-y-3">
            {error && (
              <div
                role="alert"
                className="rounded-xl bg-red-500/15 border border-red-400/30 px-3.5 py-2.5 text-xs text-red-100 leading-relaxed"
              >
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full min-h-[52px] rounded-2xl bg-white hover:bg-slate-100 disabled:opacity-65 text-slate-900 font-semibold text-sm shadow-xl flex items-center justify-center gap-3 transition-colors"
            >
              {loading ? (
                <span className="w-4 h-4 rounded-full border-2 border-slate-900 border-t-transparent animate-spin" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
              )}
              <span>{loading ? 'Conectando...' : 'Entrar com Google'}</span>
            </button>

            <button
              type="button"
              onClick={onSkipToLocal}
              disabled={loading}
              className="w-full min-h-[46px] rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 font-medium text-xs transition-colors"
            >
              Continuar sem login (modo local / offline)
            </button>
          </div>
        </main>

        <footer className="px-6 pb-8 pb-safe max-w-md w-full mx-auto text-center text-[11px] text-slate-400 shrink-0">
          Seus favoritos e histórico ficam privados na sua conta.
        </footer>
      </div>
    </div>
  );
};
