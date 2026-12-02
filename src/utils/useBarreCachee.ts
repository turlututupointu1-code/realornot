/* src/utils/useBarreCachee.ts */
import { useEffect, useRef, useState } from 'react';
import '../styles/barre-haut.css';

// Même comportement que la discussion avec l'IA : la barre du haut (flèche, titre, boutons) se cache quand on descend,
// et réapparaît dès qu'on remonte un peu. Retourne true tant que la barre doit être visible.
export const useBarreCachee = (): boolean => {
    const [visible, setVisible] = useState(true);
    const dernier = useRef(0);
    useEffect(() => {
        // Écoute en capture : fonctionne que la page défile elle-même ou un conteneur interne.
        const surDefilement = (e: Event) => {
            const cible = e.target;
            const el = cible instanceof Document ? document.scrollingElement : cible;
            if (!(el instanceof HTMLElement) || el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return;
            const y = el.scrollTop;
            if (y < 10) setVisible(true);
            else if (y > dernier.current + 4 && y > 60) setVisible(false);
            else if (y < dernier.current - 4) setVisible(true);
            dernier.current = y;
        };
        window.addEventListener('scroll', surDefilement, true);
        return () => window.removeEventListener('scroll', surDefilement, true);
    }, []);
    return visible;
};
