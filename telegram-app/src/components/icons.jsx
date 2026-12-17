const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };

export function IconFile(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M5.6 2.6h6l3 3v11c0 .5-.4 1-1 1H5.6c-.6 0-1-.5-1-1v-13c0-.6.4-1 1-1Z" />
      <path d="M11.6 2.6v3h3" />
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
export function IconVideo(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <rect x="2.4" y="4.6" width="11.2" height="10.8" rx="1.6" />
      <path d="m13.6 8.6 4-2.4v7.6l-4-2.4" />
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
export function IconDownload(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M10 3v9.5M10 12.5 6.2 8.7M10 12.5l3.8-3.8" />
      <path d="M3.5 13v2.4c0 1 .8 1.8 1.8 1.8h9.4c1 0 1.8-.8 1.8-1.8V13" />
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
export function IconExternal(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M8.2 4.4H5.6c-.7 0-1.2.5-1.2 1.2v8.8c0 .7.5 1.2 1.2 1.2h8.8c.7 0 1.2-.5 1.2-1.2v-2.6" />
      <path d="M11.6 3.6h4.8v4.8M16 4l-6.6 6.6" />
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
export function IconX(props) {
  return (
    <svg viewBox="0 0 20 20" {...base} {...props}>
      <path d="M5 5l10 10M15 5 5 15" />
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

export function IconHome(props) {
  return (<svg viewBox="0 0 24 24" {...base} {...props}><path d="M4 11 12 4l8 7" /><path d="M6 10v9h4v-5h4v5h4v-9" /></svg>);
}
export function IconLessons(props) {
  return (<svg viewBox="0 0 24 24" {...base} {...props}><path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5C4.7 19 4 18.3 4 17.5v-12Z" /><path d="M20 5.5c0-.8-.7-1.5-1.5-1.5H13v15h5.5c.8 0 1.5-.7 1.5-1.5v-12Z" /></svg>);
}
export function IconHomework(props) {
  return (<svg viewBox="0 0 24 24" {...base} {...props}><rect x="5" y="4.5" width="14" height="16" rx="2.2" /><path d="M9 4.5V3.4c0-.5.4-.9.9-.9h4.2c.5 0 .9.4.9.9v1.1" /><path d="m9 13 2.2 2.2L15.2 11" /></svg>);
}
export function IconChat(props) {
  return (<svg viewBox="0 0 24 24" {...base} {...props}><path d="M5 5h14c.6 0 1 .4 1 1v9c0 .6-.4 1-1 1h-8l-4.5 3.5V16H5c-.6 0-1-.4-1-1V6c0-.6.4-1 1-1Z" /></svg>);
}
export function IconUser(props) {
  return (<svg viewBox="0 0 24 24" {...base} {...props}><circle cx="12" cy="8.5" r="3.6" /><path d="M5 20c.7-3.7 3.5-5.6 7-5.6s6.3 1.9 7 5.6" /></svg>);
}
