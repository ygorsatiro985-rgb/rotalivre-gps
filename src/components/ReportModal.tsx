import React, { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CarFront,
  Construction,
  ShieldAlert,
  TrafficCone,
  X,
} from 'lucide-react';
import type { IncidentCategory, LatLng } from '../types/navigation';

interface ReportModalProps {
  isOpen: boolean;
  location: LatLng;
  cityName: string;
  isEffectivelyOffline: boolean;
  onClose: () => void;
  onSubmit: (data: {
    category: IncidentCategory;
    title: string;
    description: string;
    direction: string;
    roadName: string;
    city: string;
    lat: number;
    lng: number;
  }) => Promise<void>;
}

const CATEGORIES: Array<{
  id: IncidentCategory;
  label: string;
  defaultTitle: string;
  ttlLabel: string;
  icon: React.FC<{ className?: string }>;
  tone: string;
}> = [
  {
    id: 'buraco',
    label: 'Buraco',
    defaultTitle: 'Buraco na pista',
    ttlLabel: 'Expira em 7 dias',
    icon: Construction,
    tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  {
    id: 'objeto',
    label: 'Objeto na via',
    defaultTitle: 'Objeto na pista',
    ttlLabel: 'Expira em 2 h',
    icon: TrafficCone,
    tone: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
  },
  {
    id: 'acidente',
    label: 'Acidente',
    defaultTitle: 'Acidente na via',
    ttlLabel: 'Expira em 3 h',
    icon: CarFront,
    tone: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  },
  {
    id: 'interdicao',
    label: 'Interdição',
    defaultTitle: 'Via ou faixa interditada',
    ttlLabel: 'Expira em 12 h',
    icon: Ban,
    tone: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  },
  {
    id: 'lentidao',
    label: 'Lentidão',
    defaultTitle: 'Trânsito lento neste trecho',
    ttlLabel: 'Expira em 1h30',
    icon: AlertTriangle,
    tone: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-300 border-yellow-500/30',
  },
  {
    id: 'blitz',
    label: 'Operação / Blitz',
    defaultTitle: 'Operação / bloqueio viário público',
    ttlLabel: 'Expira em 4 h',
    icon: ShieldAlert,
    tone: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  },
];

const DIRECTIONS = [
  'Sentido Centro',
  'Sentido Bairro',
  'Sentido Norte',
  'Sentido Sul',
  'Sentido Leste',
  'Sentido Oeste',
  'Ambos os sentidos',
];

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  location,
  cityName,
  isEffectivelyOffline,
  onClose,
  onSubmit,
}) => {
  const [category, setCategory] = useState<IncidentCategory>('buraco');
  const [title, setTitle] = useState('Buraco na pista');
  const [roadName, setRoadName] = useState('');
  const [direction, setDirection] = useState('Sentido Centro');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const selectedMeta = CATEGORIES.find((c) => c.id === category)!;

  const handleSelectCat = (cat: IncidentCategory) => {
    setCategory(cat);
    const meta = CATEGORIES.find((c) => c.id === cat);
    if (meta) setTitle(meta.defaultTitle);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || title.trim().length < 3) return;
    setSubmitting(true);
    try {
      await onSubmit({
        category,
        title: title.trim(),
        description: description.trim(),
        direction,
        roadName: roadName.trim() || 'Via atual',
        city: cityName,
        lat: location.lat,
        lng: location.lng,
      });
      setDescription('');
      setRoadName('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Relatar ocorrência na via"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto custom-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 sm:hidden" />
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Relatar na pista</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {cityName ? `${cityName} · ` : ''}
              {location.lat.toFixed(4)}, {location.lng.toFixed(4)} · {selectedMeta.ttlLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isEffectivelyOffline && (
            <div className="text-xs bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60 rounded-xl px-3.5 py-2.5">
              Sem conexão no momento. Seu relato ficará salvo localmente e será enviado quando a internet voltar.
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            {CATEGORIES.map((item) => {
              const Icon = item.icon;
              const active = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectCat(item.id)}
                  className={`min-h-[68px] flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-medium transition-all ${
                    active
                      ? `${item.tone} ring-2 ring-blue-500/40`
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>

          {category === 'blitz' && (
            <div className="text-xs bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 border border-blue-200 dark:border-blue-800/60 rounded-xl px-3.5 py-2.5 leading-relaxed">
              Registre apenas avisos públicos e bloqueios viários confirmados. O RotaLivre não realiza rastreamento de viaturas policiais em tempo real.
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Resumo do alerta
              </label>
              <input
                type="text"
                required
                maxLength={90}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Buraco na faixa da direita"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Via / Rodovia
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={roadName}
                  onChange={(e) => setRoadName(e.target.value)}
                  placeholder="Ex: Av. Paulista, km 12..."
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Sentido da via
                </label>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {DIRECTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Detalhes (opcional)
              </label>
              <textarea
                rows={2}
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Faixa da esquerda bloqueada, desvie com cautela."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex gap-2.5 pt-1 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-12 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || title.trim().length < 3}
              className="flex-1 h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition-colors"
            >
              {submitting ? 'Enviando...' : isEffectivelyOffline ? 'Salvar na fila' : 'Enviar alerta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
