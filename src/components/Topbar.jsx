import { IconSearch, IconBell } from './icons.jsx';

export default function Topbar({ title, eyebrow }) {
  return (
    <header className="topbar">
      <div>
        <p className="topbar__eyebrow">{eyebrow}</p>
        <h1 className="topbar__title">{title}</h1>
      </div>
      <div className="topbar__spacer" />
      <label className="search">
        <IconSearch />
        <input type="text" placeholder="Search students, groups, lessons…" />
      </label>
      <button className="iconbtn" aria-label="Notifications">
        <IconBell />
        <span className="iconbtn__dot" />
      </button>
    </header>
  );
}
