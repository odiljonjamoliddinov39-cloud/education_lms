import { useEffect, useRef } from 'react';

// Popups can sit on top of popups (a file preview inside a lesson, the add-lesson
// form inside a base). Escape must close only the one on top, so every popup
// registers here and only the newest one answers the key.
const stack = [];

export function useEscapeClose(onClose) {
  // Always calls the latest onClose without re-registering on every render.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const id = Symbol('popup');
    stack.push(id);
    function onKey(e) {
      if (e.key === 'Escape' && stack[stack.length - 1] === id) closeRef.current?.();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = stack.indexOf(id);
      if (i >= 0) stack.splice(i, 1);
    };
  }, []);
}
