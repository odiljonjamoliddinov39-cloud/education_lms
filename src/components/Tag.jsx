export default function Tag({ scheme = 'neutral', children, dot = false, ...rest }) {
  return (
    <span className="tag" data-scheme={scheme} {...rest}>
      {dot && <span className="tag__dot" />}
      {children}
    </span>
  );
}
