import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bot,
  Mic,
  MicOff,
  Pause,
  Play,
  Send,
  Volume2,
  Wifi,
  CloudOff,
} from 'lucide-react';
import { requestLocalNotificationPermission } from '../lib/alertAudio';

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  engine?: 'offline-local' | 'gemini-online';
  timestamp: string;
  error?: boolean;
}

interface AICopilotPanelProps {
  messages: CopilotMessage[];
  isEffectivelyOffline: boolean;
  isThinking: boolean;
  copilotActive: boolean;
  notificationsEnabled: boolean;
  soundAlertsEnabled: boolean;
  onSend: (text: string, preferOnline?: boolean) => void;
  onSpeakText: (text: string) => void;
  onToggleCopilot: (active: boolean) => void;
  onToggleSoundAlerts: (enabled: boolean) => void;
  onToggleNotifications: (enabled: boolean) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const QUICK_PROMPTS = [
  'Qual rua estou?',
  'Bar por perto',
  'Mercado mais próximo',
  'Posto perto',
  'Próximo radar',
  'Alertas na rota',
  'Qual cidade estou?',
  'Resumo da viagem',
  'Como está o trânsito?',
  'Status offline',
];

export const AICopilotPanel: React.FC<AICopilotPanelProps> = ({
  messages,
  isEffectivelyOffline,
  isThinking,
  copilotActive,
  notificationsEnabled,
  soundAlertsEnabled,
  onSend,
  onSpeakText,
  onToggleCopilot,
  onToggleSoundAlerts,
  onToggleNotifications,
}) => {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    setSpeechSupported(!!(win.SpeechRecognition || win.webkitSpeechRecognition));
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isThinking]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || isThinking) return;
    setInput('');
    onSend(text);
  };

  const toggleMic = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) return;

    try {
      const rec = new Rec();
      rec.lang = 'pt-BR';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput('');
          onSend(transcript);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleEnableNotifications = async () => {
    if (notificationsEnabled) {
      onToggleNotifications(false);
      return;
    }
    const perm = await requestLocalNotificationPermission();
    if (perm === 'granted') {
      onToggleNotifications(true);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-[420px] pb-4">
      {/* Header status */}
      <div className="pb-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bot className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                Copiloto IA RotaLivre
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                {!copilotActive ? (
                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                    Pausado — não falará nem dará avisos automáticos
                  </span>
                ) : isEffectivelyOffline ? (
                  <>
                    <CloudOff className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                    <span>Motor local offline ativo · independente</span>
                  </>
                ) : (
                  <>
                    <Wifi className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span>Ativo ao iniciar rota · local offline + Gemini</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggleCopilot(!copilotActive)}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors whitespace-nowrap ${
              copilotActive
                ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60 hover:bg-red-100 dark:hover:bg-red-900/50'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
            aria-label={copilotActive ? 'Parar Copiloto IA' : 'Iniciar Copiloto IA'}
          >
            {copilotActive ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Parar IA</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Iniciar IA</span>
              </>
            )}
          </button>
        </div>

        {/* Guaranteed offline alert channels */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onToggleSoundAlerts(!soundAlertsEnabled)}
            className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              soundAlertsEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Sinais sonoros {soundAlertsEnabled ? 'ativos' : 'desligados'}</span>
          </button>

          <button
            type="button"
            onClick={handleEnableNotifications}
            className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              notificationsEnabled
                ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Notificações locais {notificationsEnabled ? 'ativas' : 'ativar'}</span>
          </button>
        </div>
      </div>

      {/* Quick prompts */}
      <div className="flex gap-1.5 overflow-x-auto py-2.5 custom-scroll shrink-0">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onSend(q)}
            disabled={isThinking}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 whitespace-nowrap shrink-0 transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Conversation messages */}
      <div className="flex-1 overflow-y-auto space-y-3 py-2 pr-1 custom-scroll">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                msg.role === 'user'
                  ? 'bg-blue-600 text-white rounded-br-md'
                  : msg.error
                  ? 'bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200 border border-red-200 dark:border-red-900/60 rounded-bl-md'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-md'
              }`}
            >
              {msg.text}
            </div>
            <div className="flex items-center gap-2 mt-1 px-1 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
              {msg.role === 'assistant' && msg.engine && (
                <span>
                  {msg.engine === 'offline-local' ? 'IA local offline' : 'IA Gemini online'}
                </span>
              )}
              <span>{msg.timestamp}</span>
              {msg.role === 'assistant' && !msg.error && (
                <button
                  type="button"
                  onClick={() => onSpeakText(msg.text)}
                  className="hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-0.5"
                  aria-label="Ouvir resposta"
                >
                  <Volume2 className="w-3 h-3" />
                  Ouvir
                </button>
              )}
            </div>
          </div>
        ))}

        {isThinking && (
          <div className="text-xs text-slate-500 dark:text-slate-400 px-1">
            Processando pergunta...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input row */}
      <form onSubmit={handleSubmit} className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 shrink-0">
        {speechSupported && (
          <button
            type="button"
            onClick={toggleMic}
            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              listening
                ? 'bg-red-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
            aria-label={listening ? 'Parar escuta' : 'Falar comando em português'}
            title={listening ? 'Parar escuta' : 'Falar em português'}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        )}

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            isEffectivelyOffline
              ? 'Pergunte offline (ex: próximo radar, limite...)'
              : 'Pergunte ou comande (ex: ir para GRU...)'
          }
          className="flex-1 h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
        />

        <button
          type="submit"
          disabled={!input.trim() || isThinking}
          className="min-h-[44px] min-w-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors"
          aria-label="Enviar mensagem"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
