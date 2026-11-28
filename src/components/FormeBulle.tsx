/* src/components/FormeBulle.tsx */
import React, { useLayoutEffect, useRef, useState } from 'react';

// Dessine la bulle et les bosses des icônes en un seul tracé.
const FormeBulle: React.FC = () => {
    const ref = useRef<SVGSVGElement>(null);
    const [d, setD] = useState('');

    const tracer = () => {
        const bulle = ref.current?.parentElement;
        if (!bulle) return;
        const cadre = bulle.getBoundingClientRect();
        const w = cadre.width;
        const h = cadre.height;
        const r = Math.min(parseFloat(getComputedStyle(bulle).borderTopLeftRadius) || 0, 30, h / 2);

        const haut: [number, number][] = [];
        const bas: [number, number][] = [];
        bulle.querySelectorAll('.personnage-bubble-action-btn:not(.personnage-bubble-text-btn)').forEach((btn) => {
            const b = btn.getBoundingClientRect();
            const bosse: [number, number] = [b.left - cadre.left + b.width / 2, b.width / 2];
            (btn.classList.contains('personnage-bubble-voix-haut') ? haut : bas).push(bosse);
        });
        haut.sort((a, b) => a[0] - b[0]);
        bas.sort((a, b) => b[0] - a[0]);

        let p = `M ${r} 0`;
        haut.forEach(([x, R]) => { p += ` L ${x - R} 0 A ${R} ${R} 0 0 1 ${x + R} 0`; });
        p += ` L ${w - r} 0 A ${r} ${r} 0 0 1 ${w} ${r} L ${w} ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h}`;
        bas.forEach(([x, R]) => { p += ` L ${x + R} ${h} A ${R} ${R} 0 0 1 ${x - R} ${h}`; });
        p += ` L ${r} ${h} A ${r} ${r} 0 0 1 0 ${h - r} L 0 ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
        setD(p); // même tracé = pas de nouveau rendu
    };

    useLayoutEffect(tracer);
    useLayoutEffect(() => {
        const bulle = ref.current?.parentElement;
        if (!bulle) return;
        const observateur = new ResizeObserver(tracer);
        observateur.observe(bulle);
        return () => observateur.disconnect();
    }, []);

    return (
        <svg ref={ref} className="forme-bulle" aria-hidden="true">
        <path d={d} />
        </svg>
    );
};

export default FormeBulle;
