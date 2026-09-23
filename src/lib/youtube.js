// Returns a privacy-enhanced (youtube-nocookie.com) embed URL for any of
// YouTube's link shapes (watch, youtu.be, /embed/, /shorts/, /live/), or
// null for anything else — used to decide whether a link-type material
// opens inline in the preview modal instead of a new tab. Arbitrary other
// sites can't be embedded reliably (X-Frame-Options), so they still just
// open in a new tab.
export function getYouTubeEmbedUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '');
  let videoId = null;

  if (host === 'youtu.be') {
    videoId = parsed.pathname.slice(1);
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    if (parsed.pathname === '/watch') videoId = parsed.searchParams.get('v');
    else if (parsed.pathname.startsWith('/embed/')) videoId = parsed.pathname.split('/')[2];
    else if (parsed.pathname.startsWith('/shorts/')) videoId = parsed.pathname.split('/')[2];
    else if (parsed.pathname.startsWith('/live/')) videoId = parsed.pathname.split('/')[2];
  } else {
    return null;
  }

  if (!videoId) return null;
  videoId = videoId.split(/[?&]/)[0];
  if (!/^[\w-]{6,}$/.test(videoId)) return null;

  return `https://www.youtube-nocookie.com/embed/${videoId}`;
}
