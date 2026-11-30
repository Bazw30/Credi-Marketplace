'use client';

import { useEffect, useState } from 'react';
import { Box, Layers3 } from 'lucide-react';
import Product3DViewer from './Product3DViewer';
import DepthParallaxViewer from './DepthParallaxViewer';

type SpatialAsset = {
  id: string;
  asset_type: 'model' | 'depth';
  status: 'pending' | 'in_progress' | 'succeeded' | 'failed';
  progress: number | null;
  asset_url: string | null;
  thumbnail_url: string | null;
  error_message: string | null;
};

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
        setLoading(false);
        const processing = nextAssets.some((asset) => asset.status === 'pending' || asset.status === 'in_progress');
        if (processing && attempts < 120) {
          attempts += 1;
          timer = setTimeout(refresh, 5000);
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
  }, [productId]);

  const model = assets.find((asset) => asset.asset_type === 'model' && asset.status === 'succeeded' && asset.asset_url);
  const depth = assets.find((asset) => asset.asset_type === 'depth' && asset.status === 'succeeded' && asset.asset_url);
  const running = assets.find((asset) => asset.status === 'pending' || asset.status === 'in_progress');
  const failed = assets.find((asset) => asset.status === 'failed' && asset.error_message);

  if (loading || (!model && !depth && !running && !failed)) return null;

  return (
    <section data-credi-spatial="true" className="mt-8 space-y-4" aria-label="Experiencia espacial del producto">
      <div className="flex items-center gap-2">
        <span className="grid size-10 place-items-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]"><Layers3 size={19}/></span>
        <div><h2 className="font-black">Experiencia espacial</h2><p className="text-xs text-[var(--muted)]">Visualización interactiva del producto</p></div>
      </div>
      {model?.asset_url && <Product3DViewer modelUrl={model.asset_url} title={title}/>}
      {depth?.asset_url && imageUrl && <DepthParallaxViewer imageUrl={imageUrl} depthMapUrl={depth.asset_url} title={title}/>}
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
