/* src/components/CarteMail.tsx */
import React from 'react';
import { useUiLang } from '../communs';
import type { MessageRencontre } from '../utils/rencontre';
import PhotoCourrier from './PhotoCourrier';
import { libelleEtatMail } from '../utils/courrierLocal';

interface Props {
    message: MessageRencontre;
    estMoi: boolean;
    lu: boolean;
    ouvert: boolean;
    imageRecu: string;
    imageLu: string;
    imageEnvoi: string;
    onBascule: () => void;
    onSupprimer: () => void;
}

// Un mail de la page « mail » : une image (parchemin roulé = reçu non lu, parchemin déroulé = lu, plume = envoyé)
// avec la date, et le texte qui apparaît dessous quand on touche l'image.
const CarteMail: React.FC<Props> = ({ message, estMoi, lu, ouvert, imageRecu, imageLu, imageEnvoi, onBascule, onSupprimer }) => {
    const t = useUiLang();
    const tx = t as unknown as Record<string, string | undefined>;
    const date = new Date(message.date);
    const dateTexte = Number.isNaN(date.getTime())
        ? ''
        : date.toLocaleString(undefined, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const prefixe = estMoi ? (tx.mailEnvoyeLe ?? 'Envoyé le') : (tx.mailRecuLe ?? 'Reçu le');
    const image = estMoi ? imageEnvoi : lu ? imageLu : imageRecu;
    return (
        <div className={`mail-carte${estMoi ? ' mail-carte--moi' : ''}${!estMoi && !lu ? ' mail-carte--nonlu' : ''}`}>
            <button type="button" className="mail-carte-entete" onClick={onBascule} aria-expanded={ouvert}>
                <img className="mail-carte-image" src={image} alt="" />
                <span className="mail-carte-date">{`${prefixe} ${dateTexte}${estMoi && libelleEtatMail(message.etat, tx) ? ' · ' + libelleEtatMail(message.etat, tx) : ''}`}</span>
            </button>
            {ouvert && (
                <div className="create-box mail-carte-texte">
                    <p className="personnage-field-text">{message.texte}</p>
                    {message.photo && <PhotoCourrier id={message.id} repliable />}
                </div>
            )}
            {ouvert && (
                <button type="button" className="rencontre-action-bouton-compact mail-carte-supprimer" onClick={onSupprimer}>
                    {tx.supprimerMailBtn ?? 'Supprimer'}
                </button>
            )}
        </div>
    );
};

export default CarteMail;

