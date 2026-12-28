import { type RefObject, useEffect, useState } from 'react';

const ABOVE = '[role=dialog], [role=menu]';

/**
 * Whether the mouse is in this part of the page. It watches the mouse itself, because enter and leave of React
 * don't come when a page appears under a mouse that rests, or when a sheet closes under it.
 * Something above the page, such as an open card or a menu, changes nothing.
 */
export function usePointing(area: RefObject<HTMLElement | null>): boolean {
  const [inside, setInside] = useState(false);
  useEffect(() => {
    const look = ({ target, pointerType }: PointerEvent) => {
      // A finger leaves no mark on the page when it goes away.
      if (pointerType === 'touch') return setInside(false);
      const at = target instanceof Element ? target : null;
      if (at?.closest(ABOVE) || document.body.style.pointerEvents === 'none') return;
      setInside(!!at && !!area.current?.contains(at));
    };
    const leave = () => setInside(false);
    const root = document.documentElement;
    window.addEventListener('pointermove', look);
    window.addEventListener('pointerover', look);
    // With another window in front the mouse is not yours any more.
    window.addEventListener('blur', leave);
    root.addEventListener('pointerleave', leave);
    return () => {
      window.removeEventListener('pointermove', look);
      window.removeEventListener('pointerover', look);
      window.removeEventListener('blur', leave);
      root.removeEventListener('pointerleave', leave);
    };
  }, [area]);
  return inside;
}
