'use client';

import { useEffect, useState } from 'react';
import { Box, Layers3 } from 'lucide-react';
import Product3DViewer from './Product3DViewer';
import DepthParallaxViewer from './DepthParallaxViewer';

type SpatialAsset = {
  id: string;
  asset_type: 'model' | 'depth';
  source_type: string | null;
  provider_task_id: string | null;
  status: 'pending' | 'in_progress' | 'succeeded' | 'failed';
  progress: number | null;
  asset_url: string | null;
  thumbnail_url: string | null;
  error_message: string | null;
};

type SpatialView = 'model' | 'depth';

export default function ProductSpatialPanel({
  productId,
  title,
  imageUrl,
}: {
  productId: string;
  title: string;
  imageUrl: string;
}) {
  const [assets, setAssets] = useState<SpatialAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<SpatialView>('model');
  const [canManageSpatial, setCanManageSpatial] = useState(false);
  const [refiningAssetId, setRefiningAssetId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;

    async function refresh() {
      try {
        const response = await fetch('/api/products/' + encodeURIComponent(productId) + '/spatial', {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw new Error('No fue posible consultar los activos espaciales.');
        const data = await response.json();
        if (cancelled) return;
        const nextAssets = Array.isArray(data.assets) ? data.assets as SpatialAsset[] : [];
        setAssets(nextAssets);
        setCanManageSpatial(data.canManageSpatial === true);
        setLoading(false);
        const processing = nextAssets.some((asset) => asset.status === 'pending' || asset.status === 'in_progress');
        if (processing && attempts < 120) {
          attempts += 1;
          timer = setTimeout(refresh, 8000);
        }
      } catch {
        if (!cancelled) setLoading(false);
      }
    }

    void refresh();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [productId, refreshToken]);

  const textPreview = assets.find((asset) => asset.asset_type === 'model' && asset.source_type === 'text' && asset.status === 'succeeded' && asset.provider_task_id);
  const model = assets.find((asset) => asset.asset_type === 'model' && asset.status === 'succeeded' && asset.asset_url);
  const depth = assets.find((asset) => asset.asset_type === 'depth' && asset.status === 'succeeded' && asset.asset_url);
  const running = assets.find((asset) => asset.status === 'pending' || asset.status === 'in_progress');
  const failed = assets.find((asset) => asset.status === 'failed' && asset.error_message);
  const activeView: SpatialView = model
    ? view === 'depth' && depth ? 'depth' : 'model'
    : 'depth';

  async function refineTextAsset(assetId: string) {
    setRefiningAssetId(assetId);
    setActionMessage(null);
    try {
      const response = await fetch('/api/products/' + encodeURIComponent(productId) + '/spatial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'refine-text', assetId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'No se pudo iniciar el refinamiento PBR.');
      setRefreshToken((current) => current + 1);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'No se pudo iniciar el refinamiento PBR.');
    } finally {
      setRefiningAssetId(null);
    }
  }

  if (loading || (!model && !depth && !running && !failed && !textPreview && !actionMessage)) return null;

  return (
    <section data-credi-spatial="true" className="mt-8 space-y-4" aria-label="Experiencia espacial del producto">
      <div className="flex items-center gap-2">
        <span className="grid size-10 place-items-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]"><Layers3 size={19}/></span>
        <div><h2 className="font-black">Experiencia espacial</h2><p className="text-xs text-[var(--muted)]">Visualización interactiva del producto</p></div>
      </div>

      {model && depth && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Seleccionar experiencia espacial">
          <button type="button" onClick={() => setView('model')} aria-pressed={activeView === 'model'} className={'rounded-full border px-4 py-2 text-xs font-bold transition ' + (activeView === 'model' ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]')}>
            Modelo 3D
          </button>
          <button type="button" onClick={() => setView('depth')} aria-pressed={activeView === 'depth'} className={'rounded-full border px-4 py-2 text-xs font-bold transition ' + (activeView === 'depth' ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]')}>
            Profundidad 2.5D
          </button>
        </div>
      )}

      {canManageSpatial && textPreview && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--primary)]/20 bg-[var(--surface)] p-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">La malla preliminar está lista</p>
            <p className="mt-1 text-xs text-[var(--muted)]">El siguiente paso aplica texturas y mapas PBR. Meshy puede consumir créditos adicionales.</p>
          </div>
          <button
            type="button"
            onClick={() => void refineTextAsset(textPreview.id)}
            disabled={refiningAssetId === textPreview.id}
            className="rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {refiningAssetId === textPreview.id ? 'Solicitando PBR…' : 'Aplicar texturas PBR'}
          </button>
        </div>
      )}
      {actionMessage && <p role="alert" className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-[var(--muted)]">{actionMessage}</p>}
      {activeView === 'model' && model?.asset_url && <Product3DViewer modelUrl={model.asset_url} title={title}/>}
      {activeView === 'depth' && depth?.asset_url && imageUrl && <DepthParallaxViewer imageUrl={imageUrl} depthMapUrl={depth.asset_url} title={title}/>}

      {running && (
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--primary)]/20 bg-[var(--surface)] p-4 text-sm">
          <Box className="size-5 shrink-0 text-[var(--primary)]"/>
          <div className="min-w-0 flex-1"><p className="font-bold">Preparando el activo 3D o mapa de profundidad</p><p className="mt-1 text-xs text-[var(--muted)]">El procesamiento continúa en segundo plano. No necesitas mantener esta página abierta.</p></div>
          <span className="text-xs font-black tabular-nums text-[var(--primary)]">{running.progress ?? 0}%</span>
        </div>
      )}
      {failed && <p role="status" className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-[var(--muted)]">{failed.error_message}</p>}
    </section>
  );
}
