const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };

export function IconGrid(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.5" y="2.5" width="6.5" height="6.5" rx="1.3" />
      <rect x="11" y="2.5" width="6.5" height="6.5" rx="1.3" />
      <rect x="2.5" y="11" width="6.5" height="6.5" rx="1.3" />
      <rect x="11" y="11" width="6.5" height="6.5" rx="1.3" />
    </svg>
  );
}
export function IconUsers(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <circle cx="7.2" cy="6.5" r="2.7" />
      <path d="M2 16c0-2.9 2.3-5.2 5.2-5.2S12.4 13.1 12.4 16" />
      <circle cx="14.3" cy="7.2" r="2.1" />
      <path d="M13.6 10.9c2.3.2 4.1 2.2 4.1 4.6" />
    </svg>
  );
}
export function IconCalendar(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.3" y="3.3" width="15.4" height="14" rx="1.8" />
      <path d="M2.3 7.6h15.4M6.4 2v3M13.6 2v3" />
    </svg>
  );
}
export function IconChat(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M3 5.2c0-1 .8-1.8 1.8-1.8h10.4c1 0 1.8.8 1.8 1.8v6.4c0 1-.8 1.8-1.8 1.8H9.3L5.5 16.6v-3.2H4.8c-1 0-1.8-.8-1.8-1.8z" />
    </svg>
  );
}
export function IconBook(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M2.6 4.6c1.6-.9 3.6-.9 5.2 0v10.8c-1.6-.9-3.6-.9-5.2 0z" />
      <path d="M17.4 4.6c-1.6-.9-3.6-.9-5.2 0v10.8c1.6-.9 3.6-.9 5.2 0z" />
    </svg>
  );
}
export function IconTag(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M9.4 2.6h-4a1 1 0 0 0-.7.3l-2.1 2.1a1 1 0 0 0 0 1.4l7.8 7.8a1 1 0 0 0 1.4 0l5.1-5.1a1 1 0 0 0 0-1.4L9.9 2.9a1 1 0 0 0-.5-.3Z" />
      <circle cx="6.2" cy="6.2" r="1" />
    </svg>
  );
}
export function IconClipboard(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="4" y="3.4" width="12" height="14.2" rx="1.6" />
      <path d="M7.4 2.6h5.2v2H7.4z" />
      <path d="m6.8 10.4 1.8 1.8 3.6-3.8M6.8 14.2h6.4" />
    </svg>
  );
}
export function IconLogout(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M8 17H4.8A1.8 1.8 0 0 1 3 15.2V4.8A1.8 1.8 0 0 1 4.8 3H8" />
      <path d="M13 13.5 17 10l-4-3.5M17 10H7.5" />
    </svg>
  );
}
export function IconSearch(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <circle cx="8.8" cy="8.8" r="5.6" />
      <path d="m17 17-4.3-4.3" />
    </svg>
  );
}
export function IconBell(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M5 8a5 5 0 0 1 10 0c0 4 1.4 5 1.4 5H3.6S5 12 5 8Z" />
      <path d="M8.2 16a1.8 1.8 0 0 0 3.6 0" />
    </svg>
  );
}
export function IconMessage(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M3 5.2c0-1 .8-1.8 1.8-1.8h10.4c1 0 1.8.8 1.8 1.8v6.4c0 1-.8 1.8-1.8 1.8H9.3L5.5 16.6v-3.2H4.8c-1 0-1.8-.8-1.8-1.8z" />
    </svg>
  );
}
export function IconPhone(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M4 3.4h2.8l1.2 3.4-1.8 1.4a9.6 9.6 0 0 0 4.2 4.2l1.4-1.8 3.4 1.2v2.8c0 1-.8 1.8-1.8 1.8C7.6 16.4 3.6 12.4 3 6.6c-.1-1 .7-1.8 1.7-1.8Z" />
    </svg>
  );
}
export function IconFile(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M5.6 2.6h6l3 3v11c0 .5-.4 1-1 1H5.6c-.6 0-1-.5-1-1v-13c0-.6.4-1 1-1Z" />
      <path d="M11.6 2.6v3h3" />
    </svg>
  );
}
export function IconVideo(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.4" y="4.6" width="11.2" height="10.8" rx="1.6" />
      <path d="m13.6 8.6 4-2.4v7.6l-4-2.4" />
    </svg>
  );
}
export function IconSlides(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.4" y="3.6" width="15.2" height="10" rx="1.4" />
      <path d="M6.4 17h7.2" />
    </svg>
  );
}
export function IconCoins(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <ellipse cx="8" cy="6" rx="5" ry="2.4" />
      <path d="M3 6v4c0 1.3 2.2 2.4 5 2.4s5-1.1 5-2.4V6" />
      <path d="M3 10v4c0 1.3 2.2 2.4 5 2.4 1.2 0 2.3-.2 3.2-.6" />
      <circle cx="14" cy="13" r="3.2" />
    </svg>
  );
}
export function IconWallet(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.3" y="5.2" width="15.4" height="10.6" rx="2" />
      <path d="M2.3 8.6h15.4" />
      <path d="M5 12.2h4" />
    </svg>
  );
}
export function IconAlertTriangle(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M10 2.6 18 16.4H2Z" />
      <path d="M10 8.2v3.6" />
      <circle cx="10" cy="13.7" r=".2" fill="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
export function IconCheckCircle(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="4" y="3.4" width="12" height="14.2" rx="1.6" />
      <path d="m6.8 10.4 1.8 1.8 3.6-3.8M6.8 14.2h6.4" />
    </svg>
  );
}
export function IconShield(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M10 2.4 16.8 5v5.2c0 4-2.9 6.7-6.8 7.4-3.9-.7-6.8-3.4-6.8-7.4V5Z" />
      <path d="m7.2 10 1.9 1.9 3.7-3.9" />
    </svg>
  );
}
export function IconPlus(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M10 4v12M4 10h12" />
    </svg>
  );
}
export function IconEdit(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M12.6 3.4a1.7 1.7 0 0 1 2.4 2.4L6 14.8l-3 .8.8-3Z" />
    </svg>
  );
}
export function IconTrash(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M4 6h12M8 6V4.4h4V6M6 6l.6 9.6a1 1 0 0 0 1 1h4.8a1 1 0 0 0 1-1L14 6" />
    </svg>
  );
}
export function IconImage(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.4" y="3.6" width="15.2" height="12.8" rx="1.6" />
      <circle cx="7" cy="8" r="1.6" />
      <path d="m4 15 4.4-4.4a1.6 1.6 0 0 1 2.26 0L16 15" />
    </svg>
  );
}
export function IconUpload(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M10 13V3.5M10 3.5 6.2 7.3M10 3.5l3.8 3.8" />
      <path d="M3.5 13v2.4c0 1 .8 1.8 1.8 1.8h9.4c1 0 1.8-.8 1.8-1.8V13" />
    </svg>
  );
}
export function IconDownload(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M10 3v9.5M10 12.5 6.2 8.7M10 12.5l3.8-3.8" />
      <path d="M3.5 13v2.4c0 1 .8 1.8 1.8 1.8h9.4c1 0 1.8-.8 1.8-1.8V13" />
    </svg>
  );
}
export function IconSend(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M17.5 2.5 2 8.8l5.8 2.2M17.5 2.5 11.4 18l-3.6-7M17.5 2.5 7.8 11" />
    </svg>
  );
}
export function IconLock(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="4" y="9" width="12" height="8" rx="1.8" />
      <path d="M6.4 9V6.4a3.6 3.6 0 0 1 7.2 0V9" />
    </svg>
  );
}
export function IconSun(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <circle cx="10" cy="10" r="3.6" />
      <path d="M10 2.2v2M10 15.8v2M17.8 10h-2M4.2 10h-2M15.5 4.5l-1.4 1.4M5.9 14.1l-1.4 1.4M15.5 15.5l-1.4-1.4M5.9 5.9 4.5 4.5" />
    </svg>
  );
}
export function IconMoon(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M17 11.5A7.2 7.2 0 1 1 8.5 3a5.8 5.8 0 0 0 8.5 8.5Z" />
    </svg>
  );
}
export function IconMenu(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M3 6h14M3 10h14M3 14h14" />
    </svg>
  );
}
export function IconX(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M5 5l10 10M15 5 5 15" />
    </svg>
  );
}
export function IconLink(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M8.4 11.6a3 3 0 0 0 4.2.2l2.4-2.4a3 3 0 0 0-4.2-4.2l-1.3 1.3" />
      <path d="M11.6 8.4a3 3 0 0 0-4.2-.2l-2.4 2.4a3 3 0 0 0 4.2 4.2l1.3-1.3" />
    </svg>
  );
}
export function IconMic(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="7.4" y="2.6" width="5.2" height="9.4" rx="2.6" />
      <path d="M5 9.4a5 5 0 0 0 10 0M10 14.4v3M7.4 17.4h5.2" />
    </svg>
  );
}
export function IconStop(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="4.4" y="4.4" width="11.2" height="11.2" rx="2" fill="currentColor" stroke="none" />
    </svg>
  );
}
export function IconPlay(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M6 4.2v11.6l9-5.8Z" fill="currentColor" stroke="none" />
    </svg>
  );
}
export function IconEye(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M1.6 10S4.8 4 10 4s8.4 6 8.4 6-3.2 6-8.4 6-8.4-6-8.4-6Z" />
      <circle cx="10" cy="10" r="2.6" />
    </svg>
  );
}
export function IconEyeOff(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M2.8 2.8l14.4 14.4" />
      <path d="M8.3 4.3C8.9 4.1 9.4 4 10 4c5.2 0 8.4 6 8.4 6a15 15 0 0 1-2.9 3.6M5.6 5.7A15.6 15.6 0 0 0 1.6 10s3.2 6 8.4 6c1 0 1.9-.2 2.7-.5" />
      <path d="M7.6 8.4a2.6 2.6 0 0 0 3.7 3.7" />
    </svg>
  );
}
export function IconMegaphone(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M3 8.4v3.2c0 .6.4 1 1 1h1.3l6.1 3.3c.4.2.9-.1.9-.5V4.6c0-.4-.5-.7-.9-.5L5.3 7.4H4c-.6 0-1 .4-1 1Z" />
      <path d="M14.4 8a2.6 2.6 0 0 1 0 4M6.3 12.6l.9 2.9c.15.5.6.9 1.15.9h.3a1 1 0 0 0 .95-1.3l-.7-2.3" />
    </svg>
  );
}
export function IconGlobe(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <circle cx="10" cy="10" r="7.4" />
      <path d="M2.6 10h14.8M10 2.6c2.2 2.1 3.4 4.7 3.4 7.4s-1.2 5.3-3.4 7.4c-2.2-2.1-3.4-4.7-3.4-7.4s1.2-5.3 3.4-7.4Z" />
    </svg>
  );
}
export function IconSheet(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.4" y="3.6" width="15.2" height="12.8" rx="1.6" />
      <path d="M2.4 8.2h15.2M8.2 8.2v8.2M13 8.2v8.2" />
    </svg>
  );
}
export function IconMusic(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M7.4 14.6a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4Z" />
      <path d="M9.6 12.4V3.8l6-1.2v8" />
      <path d="M13.6 12.8a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4Z" />
    </svg>
  );
}
export function IconTerminal(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.4" y="3.6" width="15.2" height="12.8" rx="1.8" />
      <path d="m5.6 7.6 3 2.6-3 2.6M10.4 12.8h4" />
    </svg>
  );
}
export function IconStar(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M10 2.6l2.35 4.76 5.25.76-3.8 3.7.9 5.23L10 14.6l-4.7 2.45.9-5.23-3.8-3.7 5.25-.76Z" />
    </svg>
  );
}

export function IconArchive(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.5" y="3" width="15" height="4" rx="1" />
      <path d="M4 7v9.5h12V7M8 10h4" />
    </svg>
  );
}
export function IconAward(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <circle cx="10" cy="8" r="4.6" />
      <path d="M7.4 12.2 6.4 17.5 10 15.7l3.6 1.8-1-5.3" />
    </svg>
  );
}
