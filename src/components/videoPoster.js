// A small cover is made from the user's local video, not from a server decode.
export function makeVideoPoster(file) {
  return new Promise(resolve => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = blob => { if (done) return; done = true; clearTimeout(timer); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); resolve(blob); };
    const timer = setTimeout(() => finish(null), 8000);
    video.muted = true; video.playsInline = true; video.preload = 'auto';
    video.onerror = () => finish(null);
    const capture = () => {
      try {
        const canvas = document.createElement('canvas'); const ratio = Math.min(1, 480 / video.videoWidth, 270 / video.videoHeight); canvas.width = Math.max(1, Math.round(video.videoWidth * ratio)); canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
        const ctx = canvas.getContext('2d'); ctx.fillStyle = '#111'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        const scale = Math.min(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
        const w = video.videoWidth * scale, h = video.videoHeight * scale;
        ctx.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        canvas.toBlob(finish, 'image/jpeg', .78);
      } catch { finish(null); }
    };
    video.onloadeddata = () => { if (video.duration > .2) { video.onseeked = capture; video.currentTime = Math.min(.5, video.duration / 3); } else capture(); };
    video.src = url;
  });
}
