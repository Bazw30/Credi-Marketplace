'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface Product3DViewerProps {
  modelUrl: string;
  title: string;
}

export default function Product3DViewer({ modelUrl, title }: Product3DViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const autoRotateRef = useRef(true);
  const zoomRef = useRef(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [autoRotate, setAutoRotate] = useState(true);
  const [zoom, setZoom] = useState(1);

  useEffect(() => { autoRotateRef.current = autoRotate; }, [autoRotate]);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    let renderer: any;
    let scene: any;
    let camera: any;
    let root: any;
    let frame = 0;
    let visible = false;
    let disposed = false;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let targetX = 0;
    let targetY = 0;
    let currentZoom = 1;
    let lastFrameTime = 0;
    let resizeObserver: ResizeObserver | undefined;
    let intersectionObserver: IntersectionObserver | undefined;
    let loadedRoot: any;
    let loadModel = () => {};
    let modelLoadStarted = false;
    let dracoLoader: any;
    let ktx2Loader: any;
    let pmrem: any;
    let environment: any;
    let floorMesh: any;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mobile = window.matchMedia('(max-width: 640px)').matches;

    const renderFrame = (now = 0) => {
      if (!visible || disposed || !renderer || !scene || !camera) return;
      frame = window.requestAnimationFrame(renderFrame);
      if (now - lastFrameTime < 1000 / 30) return;
      lastFrameTime = now;

      if (root) {
        if (autoRotateRef.current && !dragging && !reducedMotion.matches) targetY += 0.0025;
        root.rotation.x += (targetX - root.rotation.x) * 0.075;
        root.rotation.y += (targetY - root.rotation.y) * 0.075;
      }

      currentZoom += (zoomRef.current - currentZoom) * 0.12;
      camera.position.z += ((3.8 / currentZoom) - camera.position.z) * 0.08;
      renderer.render(scene, camera);
    };

    const start = () => {
      if (visible || disposed) return;
      visible = true;
      loadModel();
      if (renderer && scene && camera) renderFrame();
    };

    const stop = () => {
      visible = false;
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      lastFrameTime = 0;
    };

    const resize = () => {
      if (!host || !renderer || !camera) return;
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (visible && !frame) renderFrame();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture?.(event.pointerId);
      canvas.classList.add('is-dragging');
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      const deltaX = event.clientX - lastX;
      const deltaY = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      targetY += deltaX * 0.008;
      targetX = Math.max(-0.9, Math.min(0.9, targetX + deltaY * 0.006));
    };
    const onPointerUp = () => {
      dragging = false;
      canvas.classList.remove('is-dragging');
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      stop();
      setError('El navegador reinició el contexto gráfico. Recarga la ficha para volver a abrir el modelo.');
    };

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !mobile,
        alpha: true,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1 : 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = !mobile;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
      camera.position.set(0, 0, 3.8);
      root = new THREE.Group();
      scene.add(root);

      scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x243044, 1.65));
      const keyLight = new THREE.DirectionalLight(0xffffff, 2.8);
      keyLight.position.set(4, 6, 5);
      keyLight.castShadow = renderer.shadowMap.enabled;
      keyLight.shadow.mapSize.set(512, 512);
      scene.add(keyLight);
      const fillLight = new THREE.DirectionalLight(0x9bc7ff, 1.0);
      fillLight.position.set(-4, 1, -3);
      scene.add(fillLight);
      const rimLight = new THREE.PointLight(0xffffff, 0.7, 12);
      rimLight.position.set(0, -2, 4);
      scene.add(rimLight);

      pmrem = new THREE.PMREMGenerator(renderer);
      environment = new RoomEnvironment();
      scene.environment = pmrem.fromScene(environment, 0.04).texture;

      const loader = new GLTFLoader();
      dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
      loader.setDRACOLoader(dracoLoader);

      ktx2Loader = new KTX2Loader();
      ktx2Loader.setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/basis/');
      ktx2Loader.detectSupport(renderer);
      loader.setKTX2Loader(ktx2Loader);

      const disposeObjectTree = (object: any) => {
        object?.traverse?.((child: any) => {
          child.geometry?.dispose?.();
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          materials.filter(Boolean).forEach((material: any) => {
            for (const value of Object.values(material)) {
              if ((value as any)?.isTexture) (value as any).dispose();
            }
            material.dispose?.();
          });
        });
      };

      loadModel = () => {
        if (modelLoadStarted || disposed) return;
        modelLoadStarted = true;
        loader.load(
        modelUrl,
        (gltf: any) => {
          if (disposed) {
            disposeObjectTree(gltf.scene);
            return;
          }
          loadedRoot = gltf.scene;
          loadedRoot.traverse((child: any) => {
            if (!child.isMesh) return;
            child.castShadow = renderer.shadowMap.enabled;
            child.receiveShadow = renderer.shadowMap.enabled;
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            materials.filter(Boolean).forEach((material: any) => {
              if ('envMapIntensity' in material) material.envMapIntensity = 1.15;
              material.needsUpdate = true;
            });
          });

          const bounds = new THREE.Box3().setFromObject(loadedRoot);
          const center = bounds.getCenter(new THREE.Vector3());
          const size = bounds.getSize(new THREE.Vector3());
          const maxDimension = Math.max(size.x, size.y, size.z, 0.001);
          loadedRoot.position.sub(center);
          loadedRoot.scale.setScalar(2.15 / maxDimension);
          root.add(loadedRoot);

          floorMesh = new THREE.Mesh(
            new THREE.CircleGeometry(1.05, 48),
            new THREE.MeshBasicMaterial({ color: 0x718096, transparent: true, opacity: 0.08, depthWrite: false })
          );
          floorMesh.rotation.x = -Math.PI / 2;
          floorMesh.position.y = -1.12;
          floorMesh.scale.set(1.1, 0.42, 1);
          scene.add(floorMesh);

          setLoading(false);
          if (visible && !frame) renderFrame();
        },
        undefined,
        () => {
          if (!disposed) {
            setLoading(false);
            setError('No se pudo abrir el archivo 3D. Comprueba que sea un GLB válido y accesible.');
          }
        }
      );
      };

      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
      intersectionObserver = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) start();
        else stop();
      }, { rootMargin: '120px', threshold: 0.01 });
      intersectionObserver.observe(host);

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', onPointerUp);
      canvas.addEventListener('webglcontextlost', onContextLost);
      resize();
      setLoading(true);
      setError('');
    } catch {
      setLoading(false);
      setError('Este dispositivo no pudo iniciar WebGL. La galería de fotografías seguirá disponible.');
    }

    return () => {
      disposed = true;
      stop();
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      disposeObjectTree(loadedRoot);
      floorMesh?.geometry?.dispose?.();
      floorMesh?.material?.dispose?.();
      environment?.dispose?.();
      pmrem?.dispose?.();
      dracoLoader?.dispose?.();
      ktx2Loader?.dispose?.();
      renderer?.dispose?.();
      renderer?.forceContextLoss?.();
    };
  }, [modelUrl]);

  function changeZoom(next: number) {
    setZoom((current) => Math.max(0.65, Math.min(1.5, current + next)));
  }

  return (
    <section className="credi-spatial-viewer overflow-hidden rounded-3xl border border-[var(--border)] bg-[radial-gradient(circle_at_50%_18%,#f8fbff,#dfe8f3_60%,#cbd7e5)]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-300/70 bg-white/70 px-4 py-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[.14em] text-slate-700">Visor 3D · PBR</p>
          <p className="text-[11px] text-slate-600">Arrastra para girar · pellizca o usa los controles para ajustar la vista</p>
        </div>
        <span className="rounded-full bg-sky-900/10 px-2.5 py-1 text-[10px] font-black uppercase text-sky-900">GLB</span>
      </div>
      <div ref={hostRef} className="relative h-[340px] touch-pan-y sm:h-[440px]">
        <canvas ref={canvasRef} aria-label={'Modelo 3D de ' + title} className="h-full w-full" />
        {loading && <div className="absolute inset-0 grid place-items-center bg-white/45 text-sm font-bold text-slate-700">Preparando modelo tridimensional…</div>}
        {error && <div role="alert" className="absolute inset-x-4 bottom-4 rounded-xl border border-amber-500/30 bg-white/95 p-3 text-xs font-semibold text-slate-700">{error}</div>}
        <div className="absolute bottom-4 right-4 flex items-center gap-1 rounded-full border border-white/60 bg-white/90 p-1 shadow-lg">
          <button type="button" onClick={() => changeZoom(0.12)} aria-label="Acercar modelo" className="grid size-9 place-items-center rounded-full text-slate-800 hover:bg-slate-100"><ZoomIn size={17}/></button>
          <button type="button" onClick={() => changeZoom(-0.12)} aria-label="Alejar modelo" className="grid size-9 place-items-center rounded-full text-slate-800 hover:bg-slate-100"><ZoomOut size={17}/></button>
          <button type="button" onClick={() => { setZoom(1); setAutoRotate(true); }} aria-label="Restablecer vista" className="grid size-9 place-items-center rounded-full text-slate-800 hover:bg-slate-100"><RotateCcw size={16}/></button>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-slate-300/70 bg-white/70 px-4 py-3">
        <span className="text-[11px] font-medium text-slate-600">Luz de entorno, frontal y de relleno · materiales PBR del GLB</span>
        <button type="button" onClick={() => setAutoRotate((current) => !current)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold text-sky-900 hover:bg-sky-900/10">
          <RotateCw size={14}/>{autoRotate ? 'Pausar giro' : 'Giro automático'}
        </button>
      </div>
    </section>
  );
}
