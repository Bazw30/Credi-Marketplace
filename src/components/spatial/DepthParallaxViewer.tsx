'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface DepthParallaxViewerProps {
  imageUrl: string;
  depthMapUrl: string;
  title: string;
}

export default function DepthParallaxViewer({ imageUrl, depthMapUrl, title }: DepthParallaxViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    let renderer: any;
    let scene: any;
    let camera: any;
    let material: any;
    let frame = 0;
    let visible = false;
    let disposed = false;
    let loaded = 0;
    let resizeObserver: ResizeObserver | undefined;
    let observer: IntersectionObserver | undefined;
    const target = new THREE.Vector2(0, 0);
    const current = new THREE.Vector2(0, 0);

    const animate = () => {
      if (!visible || disposed || !renderer || !material) return;
      frame = requestAnimationFrame(animate);
      current.lerp(target, 0.07);
      material.uniforms.uOffset.value.copy(current);
      renderer.render(scene, camera);
    };
    const resize = () => {
      if (!host || !renderer || !camera) return;
      renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), false);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      if (visible && !frame) animate();
    };

    const pointerMove = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      target.set(
        Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1)),
        Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1))
      );
    };
    const pointerLeave = () => target.set(0, 0);

    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      scene = new THREE.Scene();
      camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const colorLoader = new THREE.TextureLoader();
      const depthLoader = new THREE.TextureLoader();

      const colorTexture = colorLoader.load(imageUrl, () => {
        loaded += 1;
        if (loaded === 2) {
          resize();
          if (visible) animate();
        }
      }, undefined, () => setError('No se pudo cargar la fotografía para el efecto de profundidad.'));
      const depthTexture = depthLoader.load(depthMapUrl, () => {
        loaded += 1;
        if (loaded === 2) {
          resize();
          if (visible) animate();
        }
      }, undefined, () => setError('No se pudo cargar el mapa de profundidad.'));
      colorTexture.colorSpace = THREE.SRGBColorSpace;
      depthTexture.colorSpace = THREE.NoColorSpace;
      colorTexture.minFilter = THREE.LinearFilter;
      depthTexture.minFilter = THREE.LinearFilter;

      material = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: colorTexture },
          uDepth: { value: depthTexture },
          uOffset: { value: new THREE.Vector2(0, 0) },
          uStrength: { value: 0.035 },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D uColor; uniform sampler2D uDepth; uniform vec2 uOffset; uniform float uStrength; varying vec2 vUv; void main(){ float depth = texture2D(uDepth, vUv).r; vec2 parallaxUv = vUv + (depth - 0.5) * uOffset * uStrength; parallaxUv = clamp(parallaxUv, vec2(0.001), vec2(0.999)); gl_FragColor = texture2D(uColor, parallaxUv); }',
      });
      scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));

      observer = new IntersectionObserver((entries) => {
        visible = entries.some((entry) => entry.isIntersecting);
        if (!visible) {
          if (frame) cancelAnimationFrame(frame);
          frame = 0;
        } else if (loaded === 2 && !frame) animate();
      }, { rootMargin: '100px', threshold: 0.01 });
      observer.observe(host);
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
      host.addEventListener('pointermove', pointerMove, { passive: true });
      host.addEventListener('pointerleave', pointerLeave, { passive: true });
      setError('');
    } catch {
      setError('El navegador no pudo iniciar el efecto de profundidad. Se mostrará la fotografía normal.');
    }

    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      resizeObserver?.disconnect();
      host.removeEventListener('pointermove', pointerMove);
      host.removeEventListener('pointerleave', pointerLeave);
      material?.uniforms?.uColor?.value?.dispose?.();
      material?.uniforms?.uDepth?.value?.dispose?.();
      material?.dispose?.();
      renderer?.dispose?.();
      renderer?.forceContextLoss?.();
    };
  }, [imageUrl, depthMapUrl]);

  return (
    <section className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <div><p className="text-xs font-black uppercase tracking-[.14em]">Mapa de profundidad IA</p><p className="text-[11px] text-[var(--muted)]">El paralaje responde al movimiento del cursor</p></div>
        <span className="rounded-full bg-cyan-500/10 px-2.5 py-1 text-[10px] font-black text-cyan-700">2.5D</span>
      </div>
      <div ref={hostRef} className="relative h-[280px] overflow-hidden bg-slate-100 sm:h-[360px]">
        <canvas ref={canvasRef} aria-label={'Fotografía con profundidad de ' + title} className="h-full w-full"/>
        {error && <div role="status" className="absolute inset-x-3 bottom-3 rounded-xl bg-white/95 px-3 py-2 text-xs text-slate-700">{error}</div>}
      </div>
    </section>
  );
}
