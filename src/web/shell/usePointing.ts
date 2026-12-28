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
    let away = false;
    const look = ({ type, target, pointerType }: PointerEvent) => {
      // What moves under a mouse that rests is no sign of you, when you went to another window.
      if (away && type === 'pointerover') return;
      away = false;
      // A finger leaves no mark on the page when it goes away.
      if (pointerType === 'touch') return setInside(false);
      const at = target instanceof Element ? target : null;
      if (at?.closest(ABOVE) || document.body.style.pointerEvents === 'none') return;
      setInside(!!at && !!area.current?.contains(at));
    };
    const leave = () => setInside(false);
    // With another window in front the mouse is not yours any more.
    const goAway = () => {
      away = true;
      leave();
    };
    const root = document.documentElement;
    window.addEventListener('pointermove', look);
    window.addEventListener('pointerover', look);
    window.addEventListener('blur', goAway);
    root.addEventListener('pointerleave', leave);
    return () => {
      window.removeEventListener('pointermove', look);
      window.removeEventListener('pointerover', look);
      window.removeEventListener('blur', goAway);
      root.removeEventListener('pointerleave', leave);
    };
  }, [area]);
  return inside;
}
