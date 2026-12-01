import { NextRequest, NextResponse } from 'next/server';
import { getDatabaseServerClient } from '@/lib/database/server';
import sharp from 'sharp';

export const runtime = 'nodejs';
export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };
type SourceType = 'photo' | 'multi-image' | 'video';
type SpatialAsset = {
  id: string; product_id: string; owner_id: string; asset_type: 'model' | 'depth';
  source_type: string | null; status: 'pending' | 'in_progress' | 'succeeded' | 'failed';
  progress: number | null; provider: string; provider_task_id: string | null;
  provider_endpoint: string | null; asset_url: string | null; thumbnail_url: string | null;
  error_message: string | null;
};

const MAX_MODEL_BYTES = 45 * 1024 * 1024;
const MAX_INPUT_BYTES = 3_500_000;
const MESHY = 'https://api.meshy.ai';

function fail(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function isCrediImage(value: string) {
  try {
    const url = new URL(value);
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    return Boolean(base && url.protocol === 'https:' && url.hostname === new URL(base).hostname
      && url.pathname.startsWith('/storage/v1/object/public/marketplace-media/'));
  } catch { return false; }
}

function validImage(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (isCrediImage(value)) return true;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
    && Buffer.byteLength(value, 'utf8') <= 850_000;
}

async function normalizeImageForMeshy(value: string) {
  let input: Buffer;
  if (value.startsWith('data:')) {
    const encoded = value.slice(value.indexOf(',') + 1);
    input = Buffer.from(encoded, 'base64');
  } else {
    if (!isCrediImage(value)) throw new Error('UNTRUSTED_SOURCE_IMAGE');
    const response = await fetch(value, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error('SOURCE_IMAGE_UNAVAILABLE');
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > 20 * 1024 * 1024) throw new Error('IMAGE_TOO_LARGE');
    input = Buffer.from(await response.arrayBuffer());
    if (!input.length || input.length > 20 * 1024 * 1024) throw new Error('IMAGE_TOO_LARGE');
  }

  const encode = (width: number, quality: number) => sharp(input, {
    failOn: 'error',
    limitInputPixels: 20_000_000,
  })
    .rotate()
    .resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();

  let jpeg = await encode(768, 72);
  if (jpeg.length > 600_000) jpeg = await encode(640, 62);
  if (!jpeg.length || jpeg.length > 850_000) throw new Error('SPATIAL_IMAGE_TOO_LARGE');
  return 'data:image/jpeg;base64,' + jpeg.toString('base64');
}

async function isProductOwner(supabase: Awaited<ReturnType<typeof getDatabaseServerClient>>, productId: string, userId: string) {
  const { data: product } = await supabase.from('products').select('id,store_id').eq('id', productId).maybeSingle();
  if (!product) return false;
  const { data: store } = await supabase.from('stores').select('id,vendor_id').eq('id', product.store_id).maybeSingle();
  return store?.vendor_id === userId;
}

async function meshy(path: string, init?: RequestInit) {
  const key = process.env.MESHY_API_KEY?.trim();
  if (!key) throw new Error('MESHY_NOT_CONFIGURED');
  const response = await fetch(MESHY + path, {
    ...init, headers: { Authorization: 'Bearer ' + key, ...(init?.headers ?? {}) },
    cache: 'no-store', signal: init?.signal ?? AbortSignal.timeout(45_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error('MESHY_REQUEST_FAILED') as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return result as Record<string, any>;
}

async function saveGeneratedModel(
  supabase: Awaited<ReturnType<typeof getDatabaseServerClient>>,
  userId: string, productId: string, asset: SpatialAsset, remoteUrl: string, thumbnail: string | null
) {
  let url: URL;
  try { url = new URL(remoteUrl); } catch { throw new Error('INVALID_MODEL_URL'); }
  if (url.protocol !== 'https:' || !['assets.meshy.ai', 'assets.meshy.cn'].includes(url.hostname)) throw new Error('UNTRUSTED_MODEL_HOST');
  const downloaded = await fetch(url.toString(), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(45_000) });
  if (!downloaded.ok || Number(downloaded.headers.get('content-length') ?? 0) > MAX_MODEL_BYTES) throw new Error('MODEL_DOWNLOAD_FAILED');
  const bytes = Buffer.from(await downloaded.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_MODEL_BYTES) throw new Error('MODEL_TOO_LARGE');
  if (bytes.subarray(0, 4).toString('ascii') !== 'glTF') throw new Error('INVALID_GLB_SIGNATURE');

  const path = userId + '/' + productId + '/' + asset.id + '.glb';
  const { error: uploadError } = await supabase.storage.from('product-spatial').upload(path, bytes, {
    contentType: 'model/gltf-binary', cacheControl: '31536000', upsert: true,
  });
  if (uploadError) throw new Error('SPATIAL_STORAGE_UPLOAD_FAILED');
  const { data } = supabase.storage.from('product-spatial').getPublicUrl(path);
  const { error: updateError } = await supabase.from('product_spatial_assets').update({
    status: 'succeeded', progress: 100, asset_url: data.publicUrl,
    thumbnail_url: thumbnail, error_message: null, updated_at: new Date().toISOString(),
  }).eq('id', asset.id).eq('owner_id', userId);
  if (updateError) throw new Error('SPATIAL_ASSET_UPDATE_FAILED');
  return data.publicUrl;
}

async function refreshTask(
  supabase: Awaited<ReturnType<typeof getDatabaseServerClient>>,
  userId: string, productId: string, asset: SpatialAsset
) {
  if (!asset.provider_task_id || !asset.provider_endpoint) return asset;
  const taskPath = asset.provider_endpoint.startsWith('openapi/')
    ? '/' + asset.provider_endpoint
    : '/openapi/v1/' + asset.provider_endpoint;
  const task = await meshy(taskPath + '/' + encodeURIComponent(asset.provider_task_id));
  const status = String(task.status ?? '').toUpperCase();
  const progress = Math.max(0, Math.min(100, Number(task.progress ?? asset.progress ?? 0)));

  if (status === 'SUCCEEDED' && typeof task.model_urls?.glb === 'string') {
    try {
      const assetUrl = await saveGeneratedModel(
        supabase, userId, productId, asset, task.model_urls.glb,
        typeof task.thumbnail_url === 'string' ? task.thumbnail_url : null
      );
      return { ...asset, status: 'succeeded' as const, progress: 100, asset_url: assetUrl };
    } catch {
      const message = 'No se pudo importar el GLB al almacenamiento de Credi.';
      await supabase.from('product_spatial_assets').update({
        status: 'failed', error_message: message, updated_at: new Date().toISOString(),
      }).eq('id', asset.id).eq('owner_id', userId);
      return { ...asset, status: 'failed' as const, error_message: message };
    }
  }

  if (status === 'FAILED' || status === 'CANCELED') {
    const message = typeof task.task_error?.message === 'string'
      ? task.task_error.message.slice(0, 240) : 'El proveedor no pudo generar el modelo.';
    await supabase.from('product_spatial_assets').update({
      status: 'failed', progress, error_message: message, updated_at: new Date().toISOString(),
    }).eq('id', asset.id).eq('owner_id', userId);
    return { ...asset, status: 'failed' as const, progress, error_message: message };
  }

  const nextStatus = status === 'IN_PROGRESS' ? 'in_progress' : 'pending';
  await supabase.from('product_spatial_assets').update({
    status: nextStatus, progress, updated_at: new Date().toISOString(),
  }).eq('id', asset.id).eq('owner_id', userId);
  return { ...asset, status: nextStatus as SpatialAsset['status'], progress };
}

async function createDepthAsset(
  supabase: Awaited<ReturnType<typeof getDatabaseServerClient>>,
  userId: string, productId: string, imageUrl: string
) {
  const endpoint = process.env.CREDI_DEPTH_PROVIDER_URL?.trim();
  const token = process.env.CREDI_DEPTH_PROVIDER_TOKEN?.trim();
  if (!endpoint || !token) throw new Error('DEPTH_PROVIDER_NOT_CONFIGURED');
  const providerUrl = new URL(endpoint);
  if (providerUrl.protocol !== 'https:') throw new Error('DEPTH_PROVIDER_REQUIRES_HTTPS');

  const source = await fetch(imageUrl, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!source.ok || Number(source.headers.get('content-length') ?? 0) > 20 * 1024 * 1024) throw new Error('SOURCE_IMAGE_UNAVAILABLE');
  const image = Buffer.from(await source.arrayBuffer());
  if (!image.length || image.length > 20 * 1024 * 1024) throw new Error('IMAGE_TOO_LARGE');

  const result = await fetch(providerUrl.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': source.headers.get('content-type')?.startsWith('image/') ? source.headers.get('content-type')! : 'image/jpeg',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: image, cache: 'no-store', signal: AbortSignal.timeout(50_000),
  });
  if (!result.ok || !(result.headers.get('content-type') ?? '').startsWith('image/png')) throw new Error('DEPTH_PROVIDER_FAILED');
  const png = Buffer.from(await result.arrayBuffer());
  if (!png.length || png.length > 15 * 1024 * 1024) throw new Error('DEPTH_RESULT_TOO_LARGE');

  const assetId = crypto.randomUUID();
  const path = userId + '/' + productId + '/' + assetId + '.depth.png';
  const { error: uploadError } = await supabase.storage.from('product-spatial').upload(path, png, {
    contentType: 'image/png', cacheControl: '31536000', upsert: false,
  });
  if (uploadError) throw new Error('SPATIAL_STORAGE_UPLOAD_FAILED');
  const { data } = supabase.storage.from('product-spatial').getPublicUrl(path);
  const { data: asset, error } = await supabase.from('product_spatial_assets').insert({
    id: assetId, product_id: productId, owner_id: userId, asset_type: 'depth',
    source_type: 'photo', status: 'succeeded', progress: 100, provider: 'depth-anything-v2',
    asset_url: data.publicUrl, source_media: [imageUrl],
  }).select('id,asset_type,status,progress,asset_url').single();
  if (error || !asset) throw new Error('SPATIAL_ASSET_PERSIST_FAILED');
  return asset;
}

export async function GET(_request: NextRequest, context: Context) {
  const { id } = await context.params;
  const supabase = await getDatabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id ?? null;

  const { data, error } = await supabase.from('product_spatial_assets')
    .select('id,product_id,owner_id,asset_type,source_type,status,progress,provider,provider_task_id,provider_endpoint,asset_url,thumbnail_url,error_message,created_at')
    .eq('product_id', id).order('created_at', { ascending: false }).limit(10);
  if (error) return fail('El esquema espacial no está preparado. Aplica la migración de activos 3D.', 503, 'SPATIAL_SCHEMA_NOT_READY');

  const assets = data as SpatialAsset[];
  const output: SpatialAsset[] = [];
  for (const asset of assets) {
    if (userId === asset.owner_id && asset.asset_type === 'model'
      && asset.source_type !== 'text-refine-creating'
      && ['pending', 'in_progress'].includes(asset.status)) {
      try { output.push(await refreshTask(supabase, userId, id, asset)); }
      catch { output.push(asset); }
    } else output.push(asset);
  }
  const canManageSpatial = Boolean(userId && await isProductOwner(supabase, id, userId));
  return NextResponse.json({ assets: output, canManageSpatial }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest, context: Context) {
  const { id } = await context.params;
  const supabase = await getDatabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return fail('Debes iniciar sesión para generar o adjuntar activos 3D.', 401, 'UNAUTHORIZED');
  if (!await isProductOwner(supabase, id, auth.user.id)) return fail('No tienes permiso para modificar los activos de este producto.', 404, 'PRODUCT_NOT_FOUND');

  if (Number(request.headers.get('content-length') ?? 0) > MAX_INPUT_BYTES) {
    return fail('Las imágenes de entrada superan el límite de esta solicitud.', 413, 'SPATIAL_INPUT_TOO_LARGE');
  }
  const body = await request.json().catch(() => null) as {
    action?: string; sourceType?: SourceType; images?: unknown; imageUrl?: unknown; storagePath?: unknown;
    prompt?: unknown; assetId?: unknown;
  } | null;
  if (!body) return fail('La solicitud no tiene JSON válido.', 400, 'INVALID_JSON');

  if (body.action === 'register-model') {
    const path = typeof body.storagePath === 'string' ? body.storagePath : '';
    if (!path.startsWith(auth.user.id + '/') || !path.toLowerCase().endsWith('.glb') || path.includes('..')) {
      return fail('El GLB no pertenece al almacenamiento de este vendedor.', 400, 'INVALID_MODEL_PATH');
    }
    const parts = path.split('/');
    const name = parts.pop()!;
    const folder = parts.join('/');
    const { data: files, error } = await supabase.storage.from('product-spatial').list(folder, { search: name, limit: 10 });
    if (error || !files?.some((file) => file.name === name)) return fail('No se encontró el archivo GLB cargado.', 404, 'MODEL_FILE_NOT_FOUND');
    const { data: publicUrl } = supabase.storage.from('product-spatial').getPublicUrl(path);
    const response = await fetch(publicUrl.publicUrl, { headers: { Range: 'bytes=0-3' }, cache: 'no-store', redirect: 'error' });
    if (!response.ok) return fail('No se pudo verificar el archivo GLB.', 422, 'MODEL_FILE_UNAVAILABLE');
    const signature = Buffer.from(await response.arrayBuffer()).subarray(0, 4);
    if (signature.toString('ascii') !== 'glTF') return fail('El archivo no contiene una cabecera GLB válida.', 422, 'INVALID_GLB_SIGNATURE');
    const { data: asset, error: insertError } = await supabase.from('product_spatial_assets').insert({
      product_id: id, owner_id: auth.user.id, asset_type: 'model', source_type: 'manual',
      status: 'succeeded', progress: 100, provider: 'seller-upload', asset_url: publicUrl.publicUrl,
      source_media: [{ storage_path: path }],
    }).select('id,asset_type,status,progress,asset_url').single();
    if (insertError || !asset) return fail('No fue posible registrar el modelo GLB.', 500, 'SPATIAL_ASSET_PERSIST_FAILED');
    return NextResponse.json({ asset });
  }

  if (body.action === 'text-model') {
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (prompt.length < 3 || prompt.length > 600) {
      return fail('Describe el modelo con entre 3 y 800 caracteres.', 400, 'INVALID_TEXT_PROMPT');
    }

    try {
      const created = await meshy('/openapi/v2/text-to-3d', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'preview',
          prompt,
          ai_model: 'latest',
          should_remesh: false,
          moderation: true,
          target_formats: ['glb'],
        }),
      });
      const taskId = typeof created.result === 'string' ? created.result : null;
      if (!taskId) throw new Error('MESHY_TASK_ID_MISSING');

      const { data: asset, error } = await supabase.from('product_spatial_assets').insert({
        product_id: id,
        owner_id: auth.user.id,
        asset_type: 'model',
        source_type: 'text',
        status: 'pending',
        progress: 0,
        provider: 'meshy',
        provider_task_id: taskId,
        provider_endpoint: 'openapi/v2/text-to-3d',
        source_media: [{ kind: 'text-prompt', prompt }],
      }).select('id,asset_type,status,progress,provider').single();

      if (error || !asset) {
        return fail('Meshy inició la tarea, pero Credi no pudo guardar su seguimiento. ID de tarea: ' + taskId, 500, 'SPATIAL_TASK_PERSIST_FAILED');
      }
      return NextResponse.json({ asset, taskId, phase: 'preview' }, {
        status: 202,
        headers: { 'Cache-Control': 'no-store' },
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : 'TEXT_MODEL_GENERATION_FAILED';
      const providerStatus = (error as Error & { status?: number }).status;
      const message = code === 'MESHY_NOT_CONFIGURED'
        ? 'La generación desde texto no está configurada: falta MESHY_API_KEY en este entorno.'
        : providerStatus === 401
          ? 'Meshy rechazó la credencial configurada. Revisa MESHY_API_KEY en el entorno de servidor.'
          : providerStatus === 402
            ? 'La cuenta de Meshy no tiene créditos o el plan no permite crear esta tarea.'
            : providerStatus === 403
              ? 'Meshy bloqueó el prompt por sus controles de contenido. Revisa la descripción e inténtalo de nuevo.'
              : providerStatus === 429
                ? 'Meshy alcanzó su límite temporal de solicitudes. Inténtalo más tarde.'
                : 'No se pudo iniciar la generación 3D desde texto.';
      await supabase.from('product_spatial_assets').insert({
        product_id: id,
        owner_id: auth.user.id,
        asset_type: 'model',
        source_type: 'text',
        status: 'failed',
        progress: 0,
        provider: 'meshy',
        source_media: [{ kind: 'text-prompt', prompt }],
        error_message: message,
      });
      return fail(message, code === 'MESHY_NOT_CONFIGURED' || [401, 402, 429].includes(providerStatus ?? 0) ? 503 : providerStatus === 403 ? 422 : 502, code);
    }
  }

  if (body.action === 'refine-text') {
    const assetId = typeof body.assetId === 'string' ? body.assetId : '';
    if (!assetId) return fail('Falta el identificador de la vista preliminar.', 400, 'INVALID_ASSET_ID');

    const { data: preview, error: previewError } = await supabase.from('product_spatial_assets')
      .select('id,product_id,owner_id,asset_type,source_type,status,provider,provider_task_id,provider_endpoint')
      .eq('id', assetId).eq('product_id', id).eq('owner_id', auth.user.id).maybeSingle();
    if (previewError || !preview || preview.asset_type !== 'model' || preview.provider !== 'meshy'
      || preview.source_type !== 'text' || preview.status !== 'succeeded'
      || !preview.provider_task_id || preview.provider_endpoint !== 'openapi/v2/text-to-3d') {
      return fail('Solo puedes refinar una vista preliminar de texto que haya terminado correctamente y te pertenezca.', 409, 'TEXT_PREVIEW_NOT_READY');
    }

    // Claim this preview atomically so concurrent clicks cannot create multiple paid refine tasks.
    const { data: claim, error: claimError } = await supabase.from('product_spatial_assets')
      .update({ source_type: 'text-refine-creating', status: 'in_progress', updated_at: new Date().toISOString() })
      .eq('id', assetId).eq('owner_id', auth.user.id).eq('source_type', 'text').eq('status', 'succeeded')
      .select('id').maybeSingle();
    if (claimError) return fail('No se pudo reservar la vista preliminar para el refinamiento.', 503, 'TEXT_REFINE_CLAIM_FAILED');
    if (!claim) return fail('El refinamiento ya fue solicitado o la vista preliminar cambió de estado.', 409, 'TEXT_REFINE_ALREADY_REQUESTED');

    try {
      const created = await meshy('/openapi/v2/text-to-3d', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'refine',
          preview_task_id: preview.provider_task_id,
          enable_pbr: true,
          target_formats: ['glb'],
        }),
      });
      const taskId = typeof created.result === 'string' ? created.result : null;
      if (!taskId) throw new Error('MESHY_TASK_ID_MISSING');

      const { error: updateError } = await supabase.from('product_spatial_assets').update({
        source_type: 'text-refine',
        status: 'pending',
        progress: 0,
        provider_task_id: taskId,
        provider_endpoint: 'openapi/v2/text-to-3d',
        updated_at: new Date().toISOString(),
      }).eq('id', assetId).eq('source_type', 'text-refine-creating');
      if (updateError) throw new Error('TEXT_REFINE_TRACKING_FAILED');

      return NextResponse.json({ assetId, taskId, phase: 'refine' }, {
        status: 202,
        headers: { 'Cache-Control': 'no-store' },
      });
    } catch (error) {
      await supabase.from('product_spatial_assets').update({
        source_type: 'text',
        status: 'succeeded',
        updated_at: new Date().toISOString(),
      }).eq('id', assetId).eq('source_type', 'text-refine-creating');

      const code = error instanceof Error ? error.message : 'TEXT_REFINE_FAILED';
      const providerStatus = (error as Error & { status?: number }).status;
      const message = code === 'MESHY_NOT_CONFIGURED'
        ? 'La generación desde texto no está configurada: falta MESHY_API_KEY en este entorno.'
        : providerStatus === 402
          ? 'La cuenta de Meshy no tiene créditos disponibles para aplicar las texturas.'
          : providerStatus === 429
            ? 'Meshy alcanzó su límite temporal. El modelo preliminar se conserva y puedes reintentar más tarde.'
            : 'No se pudo iniciar el refinamiento PBR. El modelo preliminar se conserva.';
      return fail(message, code === 'MESHY_NOT_CONFIGURED' || [401, 402, 429].includes(providerStatus ?? 0) ? 503 : 502, code);
    }
  }

  if (body.action === 'depth') {
    if (typeof body.imageUrl !== 'string' || !isCrediImage(body.imageUrl)) return fail('La imagen debe estar en el almacenamiento público de Credi.', 400, 'INVALID_IMAGE');
    try {
      const asset = await createDepthAsset(supabase, auth.user.id, id, body.imageUrl);
      return NextResponse.json({ asset });
    } catch (error) {
      const code = error instanceof Error ? error.message : 'DEPTH_PROCESSING_FAILED';
      const errorMessage = code === 'DEPTH_PROVIDER_NOT_CONFIGURED'
        ? 'El estimador de profundidad aún no está configurado en este entorno.'
        : 'No se pudo generar el mapa de profundidad. Puedes reintentarlo desde la ficha del producto.';
      await supabase.from('product_spatial_assets').insert({
        product_id: id,
        owner_id: auth.user.id,
        asset_type: 'depth',
        source_type: 'photo',
        status: 'failed',
        progress: 0,
        provider: 'depth-anything-v2',
        source_media: [body.imageUrl],
        error_message: errorMessage,
      });
      return fail(errorMessage, code === 'IMAGE_TOO_LARGE' ? 413 : code === 'DEPTH_PROVIDER_NOT_CONFIGURED' ? 503 : 502, code);
    }
  }

  if (body.action !== 'model') return fail('Acción espacial no reconocida.', 400, 'INVALID_ACTION');
  const sourceType = body.sourceType;
  const images = Array.isArray(body.images) ? body.images : [];
  if (!['photo', 'multi-image', 'video'].includes(String(sourceType))) return fail('Tipo de origen no válido.', 400, 'INVALID_SOURCE_TYPE');
  if (images.length < 1 || images.length > 4 || !images.every(validImage)) return fail('Envía de una a cuatro imágenes válidas o fotogramas JPEG de un vídeo.', 400, 'INVALID_IMAGES');
  if (sourceType === 'photo' && images.length !== 1) return fail('La generación desde una foto requiere una imagen.', 400, 'INVALID_IMAGE_COUNT');
  if (sourceType !== 'photo' && images.length < 2) return fail('La generación multiimagen necesita al menos dos vistas.', 400, 'INVALID_IMAGE_COUNT');

  const endpoint = images.length === 1 ? 'image-to-3d' : 'multi-image-to-3d';
  let normalizedImages: string[];
  try {
    normalizedImages = await Promise.all((images as string[]).map(normalizeImageForMeshy));
  } catch (error) {
    const code = error instanceof Error ? error.message : 'IMAGE_NORMALIZATION_FAILED';
    const message = 'No se pudieron preparar las imágenes para generar el modelo 3D. Comprueba los archivos y vuelve a intentarlo.';
    await supabase.from('product_spatial_assets').insert({
      product_id: id, owner_id: auth.user.id, asset_type: 'model', source_type: sourceType,
      status: 'failed', progress: 0, provider: 'meshy',
      source_media: images.map((image) => typeof image === 'string' && image.startsWith('data:') ? { kind: 'video-frame' } : image),
      error_message: message,
    });
    return fail(message, code === 'IMAGE_TOO_LARGE' || code === 'SPATIAL_IMAGE_TOO_LARGE' ? 413 : 422, code);
  }
  const payload = images.length === 1
    ? { image_url: normalizedImages[0], ai_model: 'latest', should_texture: true, enable_pbr: true, image_enhancement: true, remove_lighting: true, should_remesh: true, target_polycount: 50_000, target_formats: ['glb'] }
    : { image_urls: normalizedImages, ai_model: 'latest', should_texture: true, enable_pbr: true, image_enhancement: true, remove_lighting: true, should_remesh: true, target_polycount: 50_000, target_formats: ['glb'] };

  try {
    const created = await meshy('/openapi/v1/' + endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const taskId = typeof created.result === 'string' ? created.result : null;
    if (!taskId) throw new Error('MESHY_TASK_ID_MISSING');
    const { data: asset, error } = await supabase.from('product_spatial_assets').insert({
      product_id: id, owner_id: auth.user.id, asset_type: 'model', source_type: sourceType,
      status: 'pending', progress: 0, provider: 'meshy', provider_task_id: taskId,
      provider_endpoint: endpoint,
      source_media: images.map((image) => image.startsWith('data:') ? { kind: 'video-frame' } : image),
    }).select('id,asset_type,status,progress,provider').single();
    if (error || !asset) return fail('La tarea se creó, pero Credi no pudo guardar su seguimiento. Código de tarea: ' + taskId, 500, 'SPATIAL_TASK_PERSIST_FAILED');
    return NextResponse.json({ asset, taskId }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'MODEL_GENERATION_FAILED';
    const status = (error as Error & { status?: number }).status;
    const errorMessage = code === 'MESHY_NOT_CONFIGURED'
      ? 'La generación automática 3D aún no está configurada en este entorno.'
      : status === 402
        ? 'El proveedor 3D no tiene créditos disponibles para iniciar la generación.'
        : status === 429
          ? 'El proveedor 3D alcanzó su límite temporal. Puedes reintentar más tarde.'
          : 'El proveedor 3D no pudo iniciar la tarea. Comprueba la configuración e inténtalo de nuevo.';
    await supabase.from('product_spatial_assets').insert({
      product_id: id,
      owner_id: auth.user.id,
      asset_type: 'model',
      source_type: sourceType,
      status: 'failed',
      progress: 0,
      provider: 'meshy',
      source_media: images.map((image) => image.startsWith('data:') ? { kind: 'video-frame' } : image),
      error_message: errorMessage,
    });
    return fail(errorMessage, code === 'MESHY_NOT_CONFIGURED' || status === 401 || status === 402 || status === 429 ? 503 : 502, code);
  }
}
