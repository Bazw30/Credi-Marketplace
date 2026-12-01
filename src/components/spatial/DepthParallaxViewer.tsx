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
    let colorTexture: any;
    let depthTexture: any;
    let planeGeometry: any;
    let frame = 0;
    let visible = false;
    let disposed = false;
    let loaded = 0;
    let loading = false;
    let lastFrameTime = 0;
    let resizeObserver: ResizeObserver | undefined;
    let observer: IntersectionObserver | undefined;
    const target = new THREE.Vector2(0, 0);
    const current = new THREE.Vector2(0, 0);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const renderFrame = (now = 0) => {
      if (!visible || disposed || !renderer || !material) return;
      if (!reducedMotion.matches) frame = requestAnimationFrame(renderFrame);
      if (reducedMotion.matches || now - lastFrameTime >= 1000 / 30) {
        lastFrameTime = now;
        current.lerp(target, reducedMotion.matches ? 1 : 0.07);
        material.uniforms.uOffset.value.copy(current);
        renderer.render(scene, camera);
      }
    };

    const loadTextures = () => {
      if (loading || disposed) return;
      loading = true;
      const colorLoader = new THREE.TextureLoader();
      const depthLoader = new THREE.TextureLoader();

      colorTexture = colorLoader.load(imageUrl, () => {
        if (disposed) {
          colorTexture?.dispose?.();
          return;
        }
        loaded += 1;
        finishLoading();
      }, undefined, () => {
        if (!disposed) setError('No se pudo cargar la fotografía para el efecto de profundidad.');
      });
      depthTexture = depthLoader.load(depthMapUrl, () => {
        if (disposed) {
          depthTexture?.dispose?.();
          return;
        }
        loaded += 1;
        finishLoading();
      }, undefined, () => {
        if (!disposed) setError('No se pudo cargar el mapa de profundidad.');
      });
    };

    const finishLoading = () => {
      if (loaded !== 2 || disposed || !renderer) return;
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
      planeGeometry = new THREE.PlaneGeometry(2, 2);
      scene.add(new THREE.Mesh(planeGeometry, material));
      resize();
      if (visible && !frame) renderFrame();
    };

    const resize = () => {
      if (!host || !renderer || !camera) return;
      renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), false);
      if (visible && material && !frame) renderFrame();
    };

    const pointerMove = (event: PointerEvent) => {
      if (reducedMotion.matches || !visible) return;
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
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

      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
      if ('IntersectionObserver' in window) {
        observer = new IntersectionObserver((entries) => {
          visible = entries.some((entry) => entry.isIntersecting);
          if (!visible) {
            if (frame) cancelAnimationFrame(frame);
            frame = 0;
            lastFrameTime = 0;
          } else {
            loadTextures();
            if (loaded === 2 && material && !frame) renderFrame();
          }
        }, { rootMargin: '100px', threshold: 0.01 });
        observer.observe(host);
      } else {
        visible = true;
        loadTextures();
      }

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
      colorTexture?.dispose?.();
      depthTexture?.dispose?.();
      material?.dispose?.();
      planeGeometry?.dispose?.();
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
