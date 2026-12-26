import React from 'react';
import {
  CheckCircle2,
  CloudOff,
  Download,
  HardDrive,
  MapPin,
  Plane,
  RefreshCw,
  Trash2,
  Upload,
  Volume2,
  Wifi,
} from 'lucide-react';
import type {
  IncidentReport,
  NavigationSettings,
  OfflineRegionPack,
} from '../types/navigation';
import { formatTimeClock } from '../lib/geo';
import { PWAInstallButton } from './PWAInstallButton';

interface OfflinePanelProps {
  availableRegions: OfflineRegionPack[];
  downloadedRegions: OfflineRegionPack[];
  downloadingRegionId: string | null;
  downloadProgress: { done: number; total: number } | null;
  storageStats: { usedMb: number; tileCount: number };
  autoCachedAreasCount?: number;
  savedRoutesCount?: number;
  pendingReports: IncidentReport[];
  isBrowserOnline: boolean;
  settings: NavigationSettings;
  lastSyncedAt: string | null;
  onDownloadRegion: (region: OfflineRegionPack) => void;
  onDownloadVisibleArea: () => void;
  onDeleteRegion: (regionId: string) => void;
  onFocusRegion: (region: OfflineRegionPack) => void;
  onSyncPending: () => void;
  onClearCache: () => void;
  onUpdateSettings: (partial: Partial<NavigationSettings>) => void;
  onTestVoice: () => void;
}

export const OfflinePanel: React.FC<OfflinePanelProps> = ({
  availableRegions,
  downloadedRegions,
  downloadingRegionId,
  downloadProgress,
  storageStats,
  autoCachedAreasCount = 0,
  savedRoutesCount = 0,
  pendingReports,
  isBrowserOnline,
  settings,
  lastSyncedAt,
  onDownloadRegion,
  onDownloadVisibleArea,
  onDeleteRegion,
  onFocusRegion,
  onSyncPending,
  onClearCache,
  onUpdateSettings,
  onTestVoice,
}) => {
  const effectiveOffline = !isBrowserOnline || settings.simulateOffline;
  const downloadedIds = new Set(downloadedRegions.map((r) => r.id));

  return (
    <div className="space-y-5 pb-6">
      {/* CONNECTION & AIRPLANE MODE TEST */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80">
          <div className="flex items-start gap-2.5 min-w-0">
            {effectiveOffline ? (
              <CloudOff className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <Wifi className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {effectiveOffline ? 'Offline automático ativo' : 'Online · Cache automático ativo'}
              </div>
              <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                {effectiveOffline
                  ? 'Não precisa baixar nada: mapa em cache, ruas salvas, rotas recentes e voz PT-BR continuam funcionando. Trânsito ao vivo e novos relatos sincronizam quando voltar o sinal.'
                  : `O app salva automaticamente o mapa, ruas locais e suas rotas enquanto você dirige${lastSyncedAt ? ` (sincronizado às ${formatTimeClock(lastSyncedAt)})` : ''}.`}
              </p>
            </div>
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
          <div className="flex items-center gap-2.5 min-w-0">
            <Plane className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
            <div className="text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">Simular modo avião</div>
              <div className="text-slate-500 dark:text-slate-400">
                Testa mapa, busca, rota e voz 100% offline
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.simulateOffline}
            onChange={(e) => onUpdateSettings({ simulateOffline: e.target.checked })}
            className="w-5 h-5 accent-blue-600 rounded shrink-0"
          />
        </label>
      </div>

      {/* STORAGE SUMMARY & VISIBLE AREA DOWNLOAD */}
      <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-2">
          <span className="flex items-center gap-1.5 font-medium">
            <HardDrive className="w-4 h-4" />
            Salvo automaticamente
          </span>
          <span className="tabular-nums font-medium text-slate-900 dark:text-slate-200">
            {storageStats.tileCount} tiles · {storageStats.usedMb.toFixed(1)} MB
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300 font-medium">
            {autoCachedAreasCount} área(s) de ruas
          </div>
          <div className="px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50 text-blue-800 dark:text-blue-300 font-medium">
            {savedRoutesCount} rota(s) salvas
          </div>
        </div>

        <button
          type="button"
          onClick={onDownloadVisibleArea}
          disabled={effectiveOffline || downloadingRegionId !== null}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold px-4 transition-colors"
        >
          {downloadingRegionId === 'custom-visible' ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>
                Baixando área
                {downloadProgress ? ` (${downloadProgress.done}/${downloadProgress.total})` : '...'}
              </span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Baixar área visível no mapa</span>
            </>
          )}
        </button>

        <PWAInstallButton />
      </div>

      {/* PENDING OFFLINE REPORTS */}
      {pendingReports.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-900 dark:text-amber-200">
            <span>{pendingReports.length} relato(s) na fila offline</span>
            {!effectiveOffline && (
              <button
                type="button"
                onClick={onSyncPending}
                className="flex items-center gap-1 text-blue-700 dark:text-blue-300 underline"
              >
                <Upload className="w-3.5 h-3.5" />
                Enviar agora
              </button>
            )}
          </div>
          <p className="text-[11px] text-amber-800 dark:text-amber-300/90">
            Será enviado automaticamente ao servidor assim que a conexão for restabelecida.
          </p>
        </div>
      )}

      {/* PRE-BUILT & CUSTOM DOWNLOADED REGIONS */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Áreas extras (opcional p/ viagens)
          </h3>
          {(downloadedRegions.length > 0 || storageStats.tileCount > 0) && (
            <button
              type="button"
              onClick={onClearCache}
              className="text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors"
            >
              Limpar cache
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {availableRegions.map((reg) => {
            const saved = downloadedRegions.find((d) => d.id === reg.id);
            const isDownloading = downloadingRegionId === reg.id;
            return (
              <div key={reg.id} className="py-3 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {reg.name}
                      </span>
                      {saved && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {reg.description}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1">
                      {reg.nodes.length} nós viários · {reg.pois.length} locais · {reg.cameras.length} radares · ~{reg.estimatedMb} MB
                      {saved?.tilesCached ? ` · ${saved.tilesCached} tiles salvos` : ''}
                    </p>
                  </div>
                </div>

                {isDownloading && downloadProgress && (
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-150"
                      style={{
                        width: `${Math.round((downloadProgress.done / Math.max(1, downloadProgress.total)) * 100)}%`,
                      }}
                    />
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onFocusRegion(reg)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Ver no mapa
                  </button>

                  {!saved ? (
                    <button
                      type="button"
                      onClick={() => onDownloadRegion(reg)}
                      disabled={isDownloading}
                      className="min-h-[38px] flex-1 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-1.5 transition-opacity"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isDownloading ? 'Baixando...' : 'Baixar região'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onDeleteRegion(reg.id)}
                      className="min-h-[38px] px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-medium flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remover
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Custom OSM downloaded regions */}
          {downloadedRegions
            .filter((d) => d.source === 'custom-osm' && !availableRegions.some((a) => a.id === d.id))
            .map((reg) => (
              <div key={reg.id} className="py-3 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {reg.name}
                      </span>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      Área OpenStreetMap · {reg.nodes.length} nós · {reg.edges.length} vias · {reg.tilesCached ?? 0} tiles
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onFocusRegion(reg)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Ver no mapa
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRegion(reg.id)}
                    className="min-h-[38px] px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-xs font-medium flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remover
                  </button>
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* VOICE & ALERT PREFERENCES */}
      <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Voz e avisos em português
        </h3>

        <label className="flex items-center justify-between text-xs py-1">
          <span className="text-slate-700 dark:text-slate-300">Copiloto IA independente (ajuda ao iniciar rota)</span>
          <input
            type="checkbox"
            checked={settings.copilotActive}
            onChange={(e) => onUpdateSettings({ copilotActive: e.target.checked })}
            className="w-4 h-4 accent-blue-600"
          />
        </label>
        <label className="flex items-center justify-between text-xs py-1">
          <span className="text-slate-700 dark:text-slate-300">Instruções por voz (PT-BR offline)</span>
          <input
            type="checkbox"
            checked={settings.voiceEnabled}
            onChange={(e) => onUpdateSettings({ voiceEnabled: e.target.checked })}
            className="w-4 h-4 accent-blue-600"
          />
        </label>
        <label className="flex items-center justify-between text-xs py-1">
          <span className="text-slate-700 dark:text-slate-300">Sinais sonoros de alerta (100% offline)</span>
          <input
            type="checkbox"
            checked={settings.soundAlertsEnabled}
            onChange={(e) => onUpdateSettings({ soundAlertsEnabled: e.target.checked })}
            className="w-4 h-4 accent-blue-600"
          />
        </label>
        <label className="flex items-center justify-between text-xs py-1">
          <span className="text-slate-700 dark:text-slate-300">Anunciar entrada/saída de cidades</span>
          <input
            type="checkbox"
            checked={settings.announceCities}
            onChange={(e) => onUpdateSettings({ announceCities: e.target.checked })}
            className="w-4 h-4 accent-blue-600"
          />
        </label>
        <label className="flex items-center justify-between text-xs py-1">
          <span className="text-slate-700 dark:text-slate-300">Avisar ao entrar em área de risco</span>
          <input
            type="checkbox"
            checked={settings.announceRiskAreas}
            onChange={(e) => onUpdateSettings({ announceRiskAreas: e.target.checked })}
            className="w-4 h-4 accent-blue-600"
          />
        </label>
        <label className="flex items-center justify-between text-xs py-1">
          <span className="text-slate-700 dark:text-slate-300">Avisar semáforos próximos</span>
          <input
            type="checkbox"
            checked={settings.announceTrafficSignals}
            onChange={(e) => onUpdateSettings({ announceTrafficSignals: e.target.checked })}
            className="w-4 h-4 accent-blue-600"
          />
        </label>
        <label className="flex items-center justify-between text-xs py-1">
          <span className="text-slate-700 dark:text-slate-300">Desviar de áreas de risco na rota offline</span>
          <input
            type="checkbox"
            checked={settings.avoidRiskAreas}
            onChange={(e) => onUpdateSettings({ avoidRiskAreas: e.target.checked })}
            className="w-4 h-4 accent-blue-600"
          />
        </label>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>Antecedência do aviso de radar</span>
            <span className="tabular-nums font-semibold text-slate-900 dark:text-slate-200">
              {settings.cameraAlertDistanceM} m
            </span>
          </div>
          <input
            type="range"
            min={200}
            max={800}
            step={100}
            value={settings.cameraAlertDistanceM}
            onChange={(e) => onUpdateSettings({ cameraAlertDistanceM: Number(e.target.value) })}
            className="w-full accent-blue-600"
          />
        </div>

        <button
          type="button"
          onClick={onTestVoice}
          className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <Volume2 className="w-4 h-4" />
          <span>Testar voz em português</span>
        </button>

        {!downloadedIds.size && (
          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 leading-snug">
            O cache automático já salva o mapa, ruas e rotas por onde você passa. Só precisa baixar uma região acima se for viajar para uma cidade onde nunca abriu o app com internet.
          </p>
        )}
      </div>
    </div>
  );
};
