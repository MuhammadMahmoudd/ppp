import { useEffect, useState } from 'react';

/**
 * Height covered by the on-screen keyboard in a mobile browser. iPhone Safari
 * does not resize the page for its keyboard; it pushes the whole page up instead.
 * Rooms pad themselves by this much, and the page is put back where it was.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const covered = vv.scale > 1.01 ? 0 : Math.round(window.innerHeight - vv.height);
      const next = covered > 80 ? covered : 0; // smaller changes are the browser's own bars
      setInset(next);
      if (next && window.scrollY) window.scrollTo(0, 0);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}
