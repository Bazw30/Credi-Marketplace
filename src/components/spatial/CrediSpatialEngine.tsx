'use client';

import { useEffect, useState } from 'react';
import { Smartphone, SmartphoneNfc } from 'lucide-react';

type OrientationPermission = 'granted' | 'denied' | 'prompt';

type DeviceOrientationWithPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<OrientationPermission>;
};

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export default function CrediSpatialEngine() {
  const [sensorEnabled, setSensorEnabled] = useState(false);
  const [sensorSupported, setSensorSupported] = useState(false);
  const [sensorMessage, setSensorMessage] = useState('');

  useEffect(() => {
    const root = document.documentElement;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const selector = '[data-credi-spatial], article.group, article[class*="rounded"], .premium-highlight';
    const observed = new Set<Element>();
    let intersectionObserver: IntersectionObserver | undefined;
    let mutationObserver: MutationObserver | undefined;

    const resetElement = (element: HTMLElement) => {
      element.style.setProperty('--credi-tilt-x', '0deg');
      element.style.setProperty('--credi-tilt-y', '0deg');
      element.style.setProperty('--credi-depth-x', '0px');
      element.style.setProperty('--credi-depth-y', '0px');
      element.style.setProperty('--credi-light-x', '50%');
      element.style.setProperty('--credi-light-y', '50%');
    };

    const register = (element: Element) => {
      if (!(element instanceof HTMLElement) || observed.has(element)) return;
      observed.add(element);
      element.dataset.crediSpatial = 'true';
      if (!intersectionObserver) {
        element.dataset.crediSpatialActive = 'true';
        return;
      }
      intersectionObserver.observe(element);
    };

    const unregister = (element: Element) => {
      if (!observed.has(element)) return;
      intersectionObserver?.unobserve(element);
      observed.delete(element);
      if (element instanceof HTMLElement) resetElement(element);
    };

    const scan = (scope: ParentNode) => {
      if (scope instanceof Element && scope.matches(selector)) register(scope);
      scope.querySelectorAll(selector).forEach(register);
    };

    const release = (scope: ParentNode) => {
      if (scope instanceof Element && scope.matches(selector)) unregister(scope);
      scope.querySelectorAll(selector).forEach(unregister);
    };

    if ('IntersectionObserver' in window) {
      intersectionObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          const element = entry.target as HTMLElement;
          element.dataset.crediSpatialActive = entry.isIntersecting ? 'true' : 'false';
          if (!entry.isIntersecting) resetElement(element);
        }
      }, { rootMargin: '120px 0px', threshold: 0.01 });
    }

    scan(document);
    mutationObserver = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof Element) scan(node);
        });
        record.removedNodes.forEach((node) => {
          if (node instanceof Element) release(node);
        });
      }
    });
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    const onPointerMove = (event: PointerEvent) => {
      if (reducedMotion.matches || !finePointer.matches || event.pointerType !== 'mouse') return;
      const target = (event.target as Element | null)?.closest<HTMLElement>(selector);
      if (!target || target.dataset.crediSpatialActive === 'false') return;
      const rect = target.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = clamp((event.clientX - rect.left) / rect.width * 2 - 1, 1);
      const y = clamp((event.clientY - rect.top) / rect.height * 2 - 1, 1);
      target.style.setProperty('--credi-tilt-x', `${(-y * 4).toFixed(2)}deg`);
      target.style.setProperty('--credi-tilt-y', `${(x * 5).toFixed(2)}deg`);
      target.style.setProperty('--credi-depth-x', `${(x * 5).toFixed(1)}px`);
      target.style.setProperty('--credi-depth-y', `${(y * 5).toFixed(1)}px`);
      target.style.setProperty('--credi-light-x', `${((x + 1) * 50).toFixed(1)}%`);
      target.style.setProperty('--credi-light-y', `${((y + 1) * 50).toFixed(1)}%`);
    };

    const onPointerOut = (event: PointerEvent) => {
      const target = (event.target as Element | null)?.closest<HTMLElement>(selector);
      if (target && (!event.relatedTarget || !target.contains(event.relatedTarget as Node))) resetElement(target);
    };

    const onMotionPreference = () => {
      root.dataset.crediReducedMotion = reducedMotion.matches ? 'true' : 'false';
      if (reducedMotion.matches) {
        document.querySelectorAll<HTMLElement>('[data-credi-spatial]').forEach(resetElement);
      }
    };

    root.dataset.crediReducedMotion = reducedMotion.matches ? 'true' : 'false';
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerout', onPointerOut, { passive: true });
    reducedMotion.addEventListener('change', onMotionPreference);

    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerout', onPointerOut);
      reducedMotion.removeEventListener('change', onMotionPreference);
      mutationObserver?.disconnect();
      intersectionObserver?.disconnect();
    };
  }, []);

  useEffect(() => {
    setSensorSupported(typeof window !== 'undefined' && 'DeviceOrientationEvent' in window);
  }, []);

  useEffect(() => {
    if (!sensorEnabled) return;
    const onOrientation = (event: DeviceOrientationEvent) => {
      if (event.beta == null || event.gamma == null) return;
      const beta = clamp(event.beta, 25) / 25;
      const gamma = clamp(event.gamma, 25) / 25;
      const root = document.documentElement;
      root.style.setProperty('--credi-device-tilt-x', `${(-beta * 3).toFixed(2)}deg`);
      root.style.setProperty('--credi-device-tilt-y', `${(gamma * 4).toFixed(2)}deg`);
      root.style.setProperty('--credi-device-depth-x', `${(gamma * 4).toFixed(1)}px`);
      root.style.setProperty('--credi-device-depth-y', `${(beta * 4).toFixed(1)}px`);
    };
    window.addEventListener('deviceorientation', onOrientation, { passive: true });
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      document.documentElement.style.setProperty('--credi-device-tilt-x', '0deg');
      document.documentElement.style.setProperty('--credi-device-tilt-y', '0deg');
      document.documentElement.style.setProperty('--credi-device-depth-x', '0px');
      document.documentElement.style.setProperty('--credi-device-depth-y', '0px');
    };
  }, [sensorEnabled]);

  async function enableDeviceMotion() {
    if (!sensorSupported) {
      setSensorMessage('Este dispositivo no ofrece sensor de orientación.');
      return;
    }
    try {
      const orientation = DeviceOrientationEvent as DeviceOrientationWithPermission;
      if (typeof orientation.requestPermission === 'function') {
        const permission = await orientation.requestPermission();
        if (permission !== 'granted') {
          setSensorMessage('Permiso de movimiento no concedido. El efecto de cursor sigue disponible.');
          return;
        }
      }
      setSensorEnabled(true);
      setSensorMessage('Movimiento del teléfono activado.');
    } catch {
      setSensorMessage('No se pudo activar el sensor. Comprueba los permisos del navegador.');
    }
  }

  if (!sensorSupported) return null;

  return (
    <div className="credi-spatial-control" aria-live="polite">
      <button
        type="button"
        onClick={() => sensorEnabled ? setSensorEnabled(false) : void enableDeviceMotion()}
        className="credi-spatial-toggle"
        aria-pressed={sensorEnabled}
        title={sensorEnabled ? 'Desactivar profundidad por movimiento' : 'Activar profundidad por movimiento'}
      >
        {sensorEnabled ? <SmartphoneNfc size={17} aria-hidden="true" /> : <Smartphone size={17} aria-hidden="true" />}
        <span>{sensorEnabled ? 'Movimiento activo' : 'Vista espacial'}</span>
      </button>
      {sensorMessage && <span className="credi-spatial-status">{sensorMessage}</span>}
    </div>
  );
}
