/* src/components/BoutonDirect.tsx */
import React, { useEffect, useState } from 'react';
import * as RouterDom from 'react-router-dom';
import { useUiLang, useThemeAssets } from '../communs';
import '../styles/video-direct.css';
import { statutDirect } from '../utils/rencontre';

interface Props {
    pseudo: string;
    prenom: string;
}

// Bouton « Direct » de la conversation par mail : ouvre le salon de discussion en direct avec cette personne.
// S'anime (voir .rencontre-direct-btn--attente, couleur --direct-attente-couleur du thème) quand l'autre personne
// est déjà dans le salon et vous y attend. Vérifie toutes les 4 s, seulement quand l'appli est visible.
const INTERVALLE_STATUT_MS = 4000;

const BoutonDirect: React.FC<Props> = ({ pseudo, prenom }) => {
    const t = useUiLang();
    const tx = t as unknown as Record<string, string | undefined>;
    const navigate = RouterDom.useNavigate();
    const [attente, setAttente] = useState(false);
    const images = useThemeAssets() as unknown as Record<string, string | undefined>;
    const libelle = tx.directBtn ?? 'Direct';

    useEffect(() => {
        let annule = false;
        const verifier = async () => {
            if (document.hidden) return;
            try {
                const statut = await statutDirect(pseudo);
                if (!annule) setAttente(statut.autreEnAttente);
            } catch {
                if (!annule) setAttente(false);
            }
        };
        verifier();
        const idIntervalle = window.setInterval(verifier, INTERVALLE_STATUT_MS);
        return () => {
            annule = true;
            window.clearInterval(idIntervalle);
        };
    }, [pseudo]);

    return (
        <button
            type="button"
            title={libelle}
            aria-label={libelle}
            className={`rencontre-action-bouton-compact rencontre-direct-btn${images.decrocher ? ' bouton-icone' : ''}${attente ? ' rencontre-direct-btn--attente' : ''}`}
            onClick={() => navigate(`/mode-reel/direct/${pseudo}`, { state: { prenom } })}
        >
            {images.decrocher ? <img className="video-direct-icone" src={images.decrocher} alt="" /> : libelle}
        </button>
    );
};

export default BoutonDirect;

