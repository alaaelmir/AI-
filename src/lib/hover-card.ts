import { useEffect } from 'react';
import { Platform } from 'react-native';

// The hover lift of the Lectures pages, and of no other page. A card opts in by spreading
// hoverCard; the rule only reaches cards inside an element with nativeID "library" or "lecture",
// and it is removed with the page.
export const hoverCard = { dataSet: { card: 'true' } } as object;

export function useHoverCards(blue: string) {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const card = ':is(#library, #lecture) [data-card]';
    const ease = '220ms cubic-bezier(0.2, 0.7, 0.3, 1)';
    const style = document.createElement('style');
    // The ring is a shadow, so nothing changes size. A card inside a card does not move twice,
    // and the strip under a lifted card stops it jittering when the pointer is on its edge.
    style.textContent = `@media (hover:hover){
      ${card}{transition:translate ${ease},box-shadow ${ease},border-color ${ease},background-color ${ease};}
      ${card}:hover{translate:0 -3px;border-color:${blue};box-shadow:0 0 0 1.5px ${blue},0 10px 24px rgba(28, 25, 21, 0.1);}
      ${card} [data-card]:hover{translate:none;}
      ${card}:hover::after{content:'';position:absolute;left:0;right:0;top:100%;height:4px;}}
      @media (prefers-reduced-motion:reduce){${card}{transition:none;}${card}:hover{translate:none !important;}}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, [blue]);
}
