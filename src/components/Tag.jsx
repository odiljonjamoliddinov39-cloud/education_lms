export default function Tag({ scheme = 'neutral', children, dot = false }) {
  return (
    <span className="tag" data-scheme={scheme}>
      {dot && <span className="tag__dot" />}
      {children}
    </span>
  );
}
