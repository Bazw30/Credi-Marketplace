export async function extractSpatialVideoFrames(videoUrl: string, count = 4): Promise<string[]> {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  const waitFor = (eventName: 'loadedmetadata' | 'seeked' | 'error') => new Promise<void>((resolve, reject) => {
    const onSuccess = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error('No se pudo leer el vídeo. Comprueba CORS del bucket y que el archivo sea válido.')); };
    const cleanup = () => {
      video.removeEventListener(eventName, onSuccess);
      video.removeEventListener('error', onError);
    };
    video.addEventListener(eventName, onSuccess, { once: true });
    video.addEventListener('error', onError, { once: true });
  });

  try {
    const metadataReady = waitFor('loadedmetadata');
    video.src = videoUrl;
    await metadataReady;
    if (!Number.isFinite(video.duration) || video.duration < 1) {
      throw new Error('El vídeo debe durar al menos un segundo para extraer vistas.');
    }

    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('No se pudo preparar el procesador de fotogramas.');

    const sampleCount = Math.max(2, Math.min(4, count));
    const samples = Array.from({ length: sampleCount }, (_, index) => {
      const fraction = 0.08 + (0.84 * index) / (sampleCount - 1);
      return Math.max(0, Math.min(video.duration - 0.05, video.duration * fraction));
    });

    const frames: string[] = [];
    for (const time of samples) {
      const seeked = waitFor('seeked');
      video.currentTime = time;
      await seeked;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL('image/jpeg', 0.72));
    }
    return frames;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}
