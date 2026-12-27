import React from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  MapPin,
  Mic,
  MicOff,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { VoiceConversationState } from '../hooks/useHandsFreeCopilot';
import type {
  AccidentRiskAssessment,
  CityTransitionEvent,
  IncidentReport,
  ManeuverType,
  RiskArea,
  RouteOption,
  RouteStep,
  SpeedCamera,
} from '../types/navigation';
import {
  estimateIncidentCategoryLabel,
  formatDistance,
  formatDuration,
  formatEtaTime,
} from '../lib/geo';

interface NavigationHUDProps {
  route: RouteOption;
  currentStep: RouteStep | null;
  distanceToStepM: number;
  remainingDistanceM: number;
  remainingDurationS: number;
  speedKmh: number;
  speedLimitKmh: number | null;
  speedLimitSource: string | null;
  currentCity: string | null;
  currentStreetName?: string | null;
  cityTransition: CityTransitionEvent | null;
  nearbyCamera: { camera: SpeedCamera; distanceM: number } | null;
  nearbyIncident: { incident: IncidentReport; distanceM: number } | null;
  activeAccidentRisk?: AccidentRiskAssessment | null;
  activeRiskArea: RiskArea | null;
  isSimulating: boolean;
  isPaused: boolean;
  voiceEnabled: boolean;
  copilotActive: boolean;
  recalculating: boolean;
  voiceConvState?: VoiceConversationState;
  voiceConvEnabled?: boolean;
  voiceConvSupported?: boolean;
  isAiSpeaking?: boolean;
  heardTranscript?: string;
  onToggleVoiceConversation?: () => void;
  onStopSpeaking?: () => void;
  onToggleVoice: () => void;
  onToggleCopilot: () => void;
  onTogglePause: () => void;
  onSimulateDetour: () => void;
  onRecalculate: () => void;
  onEndNavigation: () => void;
  onOpenReport: () => void;
  onQuickAISummary?: () => void;
}

function ManeuverIcon({ type }: { type: ManeuverType }) {
  const cls = 'w-9 h-9 text-white shrink-0';
  switch (type) {
    case 'left':
    case 'sharp-left':
    case 'slight-left':
      return <CornerUpLeft className={cls} />;
    case 'right':
    case 'sharp-right':
    case 'slight-right':
      return <CornerUpRight className={cls} />;
    case 'uturn':
      return <RotateCcw className={cls} />;
    case 'arrive':
      return <Flag className={cls} />;
    default:
      return <ArrowUp className={cls} />;
  }
}

export const NavigationHUD: React.FC<NavigationHUDProps> = ({
  route,
  currentStep,
  distanceToStepM,
  remainingDistanceM,
  remainingDurationS,
  speedKmh,
  speedLimitKmh,
  speedLimitSource,
  currentCity,
  currentStreetName,
  cityTransition,
  nearbyCamera,
  nearbyIncident,
  activeAccidentRisk,
  activeRiskArea,
  isSimulating,
  isPaused,
  voiceEnabled,
  copilotActive,
  recalculating,
  voiceConvState = 'idle',
  voiceConvEnabled = false,
  voiceConvSupported = false,
  isAiSpeaking = false,
  heardTranscript = '',
  onToggleVoiceConversation,
  onStopSpeaking,
  onToggleVoice,
  onToggleCopilot,
  onTogglePause,
  onSimulateDetour,
  onRecalculate,
  onEndNavigation,
  onOpenReport,
  onQuickAISummary,
}) => {
  const isOverLimit = speedLimitKmh !== null && speedKmh > speedLimitKmh + 3;

  return (
    <>
      {/* TOP TURN-BY-TURN BANNER */}
      <div className="pointer-events-none fixed top-0 left-0 right-0 z-30 p-3 pt-safe lg:pl-[404px]">
        <div className="max-w-xl mx-auto space-y-2 pointer-events-auto">
          <div className="rounded-2xl bg-slate-900/95 dark:bg-emerald-950/95 text-white shadow-2xl border border-white/10 overflow-hidden backdrop-blur-md">
            <div className="flex items-center gap-3.5 px-4 py-3.5">
              <div className="w-12 h-12 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
                {recalculating ? (
                  <RefreshCw className="w-6 h-6 text-white animate-spin" />
                ) : (
                  <ManeuverIcon type={currentStep?.maneuver ?? 'straight'} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-2xl font-bold tabular-nums tracking-tight">
                    {recalculating ? 'Recalculando...' : formatDistance(distanceToStepM)}
                  </span>
                  <span className="text-xs text-emerald-300 truncate">
                    {route.source === 'offline-graph' ? 'Rota offline' : 'Rota online'}
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-100 truncate">
                  {recalculating
                    ? 'Buscando novo caminho a partir da sua posição'
                    : currentStep?.instruction ?? 'Siga a rota destacada'}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleVoice}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 transition-colors shrink-0"
                aria-label={voiceEnabled ? 'Silenciar voz' : 'Ativar voz'}
                title={voiceEnabled ? 'Silenciar voz' : 'Ativar voz'}
              >
                {voiceEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-400" />}
              </button>
            </div>
          </div>

          {/* HANDS-FREE VOICE CONVERSATION & ONE-TAP STOP SPEAKING STRIP */}
          {(voiceConvEnabled || isAiSpeaking || voiceConvState === 'denied') && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={isAiSpeaking && onStopSpeaking ? onStopSpeaking : onToggleVoiceConversation}
                className={`flex-1 min-h-[48px] rounded-xl px-3.5 py-2 shadow-lg flex items-center gap-2.5 text-xs font-semibold backdrop-blur-md text-left transition-colors ${
                  voiceConvState === 'denied'
                    ? 'bg-red-700/95 text-white'
                    : isAiSpeaking || voiceConvState === 'speaking'
                    ? 'bg-blue-700/95 text-white ring-2 ring-white/40'
                    : voiceConvState === 'thinking'
                    ? 'bg-amber-600/95 text-white'
                    : voiceConvState === 'standby'
                    ? 'bg-slate-900/90 text-slate-100 border border-white/15'
                    : 'bg-emerald-700/95 text-white'
                }`}
              >
                <span className="relative flex h-3 w-3 shrink-0">
                  {voiceConvState === 'listening' && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-3 w-3 ${
                      voiceConvState === 'standby' ? 'bg-emerald-400' : 'bg-white'
                    }`}
                  />
                </span>
                <span className="truncate flex-1">
                  {voiceConvState === 'denied'
                    ? 'Microfone bloqueado — toque para liberar'
                    : isAiSpeaking || voiceConvState === 'speaking'
                    ? 'IA falando — diga "para" para interromper'
                    : voiceConvState === 'thinking'
                    ? heardTranscript
                      ? `Entendi: "${heardTranscript}"...`
                      : 'Preparando resposta por voz...'
                    : voiceConvState === 'standby'
                    ? 'Em espera — diga "Ei IA" ou "Rota Livre"'
                    : heardTranscript
                    ? `Ouvi: "${heardTranscript}"`
                    : 'Pode falar — estou ouvindo'}
                </span>
                {voiceConvState !== 'denied' && (
                  <Mic className="w-4 h-4 shrink-0 opacity-90" />
                )}
              </button>

              {isAiSpeaking && onStopSpeaking && (
                <button
                  type="button"
                  onClick={onStopSpeaking}
                  className="min-h-[48px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-lg flex items-center gap-1.5 shrink-0 transition-colors"
                  aria-label="Parar de falar agora"
                >
                  <VolumeX className="w-4 h-4" />
                  <span>Parar</span>
                </button>
              )}
            </div>
          )}

          {/* CITY TRANSITION BANNER */}
          {cityTransition && (
            <div className="rounded-xl bg-blue-700/95 text-white px-3.5 py-2.5 shadow-lg flex items-center gap-2.5 text-sm font-medium backdrop-blur-md">
              <MapPin className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {cityTransition.exitedCity
                  ? `Saindo de ${cityTransition.exitedCity} · Entrando em ${cityTransition.enteredCity}`
                  : `Entrando em ${cityTransition.enteredCity}`}
              </span>
            </div>
          )}

          {/* APPROACHING SPEED CAMERA */}
          {nearbyCamera && (
            <div className="rounded-xl bg-white/95 dark:bg-slate-900/95 border border-red-300 dark:border-red-800 px-3.5 py-2.5 shadow-lg flex items-center gap-3 backdrop-blur-md">
              <div className="w-9 h-9 rounded-full bg-white border-[3px] border-red-600 text-slate-900 font-bold text-xs tabular-nums flex items-center justify-center shrink-0">
                {nearbyCamera.camera.reliableLimit && nearbyCamera.camera.maxSpeedKmh
                  ? nearbyCamera.camera.maxSpeedKmh
                  : '!'}
              </div>
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-semibold text-red-700 dark:text-red-400 truncate">
                  {nearbyCamera.camera.name} · em {formatDistance(nearbyCamera.distanceM)}
                </div>
                <div className="text-slate-600 dark:text-slate-400 truncate">
                  {nearbyCamera.camera.roadName} · {nearbyCamera.camera.direction}
                </div>
              </div>
            </div>
          )}

          {/* APPROACHING HAZARD / AI ACCIDENT MONITOR */}
          {nearbyIncident && (() => {
            const level = activeAccidentRisk?.riskLevel ?? 'medio';
            const isCritical = level === 'critico' || nearbyIncident.incident.category === 'acidente';
            const borderCls = isCritical
              ? 'border-red-500 dark:border-red-600'
              : level === 'alto'
              ? 'border-orange-400 dark:border-orange-600'
              : 'border-amber-300 dark:border-amber-700';
            const badgeBg = isCritical
              ? 'bg-red-600'
              : level === 'alto'
              ? 'bg-orange-600'
              : 'bg-amber-500';
            return (
              <div className={`rounded-xl bg-white/95 dark:bg-slate-900/95 border-2 ${borderCls} px-3.5 py-2.5 shadow-lg flex items-center gap-3 backdrop-blur-md`}>
                <div className={`w-9 h-9 rounded-lg ${badgeBg} text-white flex items-center justify-center shrink-0`}>
                  {nearbyIncident.incident.category === 'blitz' ? (
                    <ShieldAlert className="w-5 h-5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {estimateIncidentCategoryLabel(nearbyIncident.incident.category)} · em{' '}
                    {formatDistance(nearbyIncident.distanceM)}
                    {activeAccidentRisk?.onActiveRoute ? ' · Na sua rota' : ''}
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 truncate">
                    {nearbyIncident.incident.title} · {nearbyIncident.incident.direction}
                  </div>
                  {activeAccidentRisk?.shortAdvice && (
                    <div className="text-[11px] font-medium text-red-700 dark:text-red-300 truncate mt-0.5">
                      IA: {activeAccidentRisk.shortAdvice}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* RISK AREA WARNING (WITH SOURCE & DATE) */}
          {activeRiskArea && (
            <div className="rounded-xl bg-red-950/92 text-red-50 border border-red-700/60 px-3.5 py-2.5 shadow-lg text-xs backdrop-blur-md">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-300 shrink-0" />
                <span className="truncate">Área de atenção histórica: {activeRiskArea.name}</span>
              </div>
              <p className="text-red-200/90 mt-0.5 text-[11px] leading-snug">
                Fonte: {activeRiskArea.source} · Ref.: {activeRiskArea.referenceDate}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM DRIVING CONTROLS & SPEEDOMETER */}
      <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-30 p-3 pb-safe lg:pl-[404px]">
        <div className="max-w-2xl mx-auto flex flex-col gap-2.5">
          {/* Row above ETA bar: Speedometer + Limit Plaque on Left, Quick Report on Right */}
          <div className="flex items-end justify-between gap-3 pointer-events-none">
            <div className="pointer-events-auto flex items-center gap-2">
              <div
                className={`r19-plaque w-14 h-14 rounded-full border-[4.5px] flex flex-col items-center justify-center leading-none ${
                  speedLimitKmh !== null
                    ? 'bg-white border-red-600 text-slate-900'
                    : 'bg-white/90 border-slate-400 text-slate-500'
                }`}
                title={speedLimitSource ? `Fonte do limite: ${speedLimitSource}` : 'Sem dado confiável de limite'}
              >
                <span className="font-display text-xl font-bold tabular-nums">
                  {speedLimitKmh !== null ? speedLimitKmh : '--'}
                </span>
                <span className="text-[8px] font-semibold uppercase tracking-wider">km/h</span>
              </div>
              <div
                className={`px-3 py-2 rounded-2xl shadow-lg border backdrop-blur-md transition-colors ${
                  isOverLimit
                    ? 'bg-red-600 border-red-400 text-white'
                    : 'bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                }`}
              >
                <div className="font-display text-2xl font-bold tabular-nums leading-none">
                  {Math.round(speedKmh)}
                </div>
                <div className={`text-[10px] font-medium mt-0.5 ${isOverLimit ? 'text-red-100' : 'text-slate-500 dark:text-slate-400'}`}>
                  {isOverLimit ? 'Acima do limite' : currentCity ?? 'km/h'}
                </div>
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap justify-end">
              {isAiSpeaking && onStopSpeaking && (
                <button
                  type="button"
                  onClick={onStopSpeaking}
                  className="min-h-[54px] px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm shadow-xl ring-2 ring-red-300 flex items-center gap-2 transition-colors whitespace-nowrap"
                  aria-label="Fazer a IA parar de falar"
                  title="Parar a fala da IA imediatamente"
                >
                  <VolumeX className="w-5 h-5" />
                  <span>Parar fala</span>
                </button>
              )}
              {voiceConvSupported && onToggleVoiceConversation && (
                <button
                  type="button"
                  onClick={onToggleVoiceConversation}
                  className={`min-h-[54px] px-4 rounded-2xl font-bold text-sm shadow-xl flex items-center gap-2 transition-all whitespace-nowrap ${
                    voiceConvEnabled
                      ? isAiSpeaking || voiceConvState === 'speaking'
                        ? 'bg-blue-600 text-white ring-2 ring-blue-300'
                        : 'bg-emerald-600 text-white ring-2 ring-emerald-300 animate-pulse'
                      : voiceConvState === 'denied'
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-slate-900/95 hover:bg-slate-800 text-white border border-white/25'
                  }`}
                  aria-label={voiceConvEnabled ? 'Pausar conversa por voz' : 'Falar com a IA por voz'}
                  title={voiceConvEnabled ? 'Pausar escuta mãos livres' : 'Conversar sem olhar para o celular'}
                >
                  {voiceConvEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                  <span>
                    {voiceConvEnabled
                      ? isAiSpeaking || voiceConvState === 'speaking'
                        ? 'Interromper'
                        : 'Ouvindo'
                      : 'Falar'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onToggleCopilot}
                className={`min-h-[50px] px-3 rounded-2xl font-semibold text-xs shadow-lg flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  copilotActive
                    ? 'bg-slate-900/95 dark:bg-slate-800 text-white border border-white/15 hover:bg-slate-800'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
                title={copilotActive ? 'Parar ajuda automática do Copiloto IA' : 'Iniciar ajuda automática do Copiloto IA'}
              >
                {copilotActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span className="hidden sm:inline">{copilotActive ? 'Parar IA' : 'Iniciar IA'}</span>
              </button>
              {onQuickAISummary && (
                <button
                  type="button"
                  onClick={onQuickAISummary}
                  className="min-h-[50px] px-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-lg flex items-center gap-1.5 transition-colors"
                  title="Resumo imediato por voz (Copiloto IA offline)"
                >
                  <Bot className="w-4 h-4" />
                  <span className="whitespace-nowrap">IA</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenReport}
                className="min-h-[50px] px-3.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm shadow-lg flex items-center gap-1.5 transition-colors"
              >
                <AlertTriangle className="w-4 h-4" />
                <span className="whitespace-nowrap">Relatar</span>
              </button>
            </div>
          </div>

          {/* ETA & Action Bar */}
          <div className="pointer-events-auto rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 shadow-2xl px-4 py-3 backdrop-blur-md flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                  {formatDuration(remainingDurationS)}
                </span>
                <span className="text-sm text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                  · {formatDistance(remainingDistanceM)}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                Chegada {formatEtaTime(remainingDurationS)}
                {currentStreetName ? ` · ${currentStreetName}` : currentCity ? ` · ${currentCity}` : ''}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isSimulating && (
                <>
                  <button
                    type="button"
                    onClick={onTogglePause}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                    aria-label={isPaused ? 'Retomar simulação' : 'Pausar simulação'}
                    title={isPaused ? 'Retomar simulação' : 'Pausar simulação'}
                  >
                    {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={onSimulateDetour}
                    className="min-h-[44px] px-2.5 flex items-center gap-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-900/60 text-xs font-semibold transition-colors whitespace-nowrap"
                    title="Simular saída da rota para testar recálculo automático"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Testar desvio</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onRecalculate}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                aria-label="Recalcular rota"
                title="Recalcular rota"
              >
                <RefreshCw className={`w-4 h-4 ${recalculating ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onEndNavigation}
                className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                <span>Sair</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
