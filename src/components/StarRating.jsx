import { useState } from 'react';
import { IconStar } from './icons.jsx';

export default function StarRating({ value, busy, onRate }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;

  return (
    <div className="star-rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className="star-rating__star"
          data-filled={n <= shown}
          disabled={busy}
          onMouseEnter={() => setHover(n)}
          onClick={() => onRate(n)}
          aria-label={`${n} star${n === 1 ? '' : 's'}`}
        >
          <IconStar fill={n <= shown ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  );
}
