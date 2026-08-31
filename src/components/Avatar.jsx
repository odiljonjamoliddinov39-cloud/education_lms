export default function Avatar({ tint = 1, initials = '', className = '' }) {
  return (
    <div className={`avatar ${className}`} data-tint={tint}>
      {initials}
    </div>
  );
}
