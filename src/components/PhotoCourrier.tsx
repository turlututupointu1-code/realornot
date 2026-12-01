/* src/components/PhotoCourrier.tsx */
import React, { useEffect, useState } from 'react';
import { useUiLang, useThemeAssets } from '../communs';
import { lirePhoto } from '../utils/courrierLocal';
import { enregistrerPhoto } from '../utils/enregistrerPhoto';

// Photo d'un mail ou du Direct : lue sur le téléphone (IndexedDB), jamais depuis le serveur à l'affichage.
// repliable : fermée au départ, un toucher l'ouvre, un autre la referme.
const PhotoCourrier: React.FC<{ id: string; repliable?: boolean }> = ({ id, repliable = false }) => {
    const t = useUiLang();
    const tx = t as unknown as Record<string, string | undefined>;
    const assets = useThemeAssets();
    const images = assets as unknown as { mailRecu?: string; mailLu?: string; appareilphoto: string };
    const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
    const [ouverte, setOuverte] = useState(!repliable);
    const [dejaVue, setDejaVue] = useState(false);
    const [etat, setEtat] = useState<'' | 'encours' | 'ok' | 'echec'>('');

    useEffect(() => {
        let annule = false;
        let objet: string | null = null;
        lirePhoto(id).then((blob) => {
            if (annule || !blob) return;
            objet = URL.createObjectURL(blob);
            setPhoto({ blob, url: objet });
        });
        return () => {
            annule = true;
            if (objet) URL.revokeObjectURL(objet);
        };
    }, [id]);

    if (!photo) return null;

    const basculer = () => {
        if (!repliable) return;
        setOuverte((o) => !o);
        setDejaVue(true);
    };
    const enregistrer = async () => {
        setEtat('encours');
        try {
            setEtat((await enregistrerPhoto(photo.blob, id)) ? 'ok' : '');
        } catch {
            setEtat('echec');
        }
    };

    if (!ouverte) {
        return (
            <button type="button" className="mail-carte-entete" onClick={basculer} aria-expanded={false}>
                <img className="mail-carte-image" src={(dejaVue ? images.mailLu : images.mailRecu) ?? images.appareilphoto} alt="" />
                <span className="mail-carte-date">{tx.voirPhotoBtn ?? 'Voir la photo'}</span>
            </button>
        );
    }
    return (
        <>
            <img className="mail-photo" src={photo.url} alt="" onClick={basculer} />
            <button type="button" className="rencontre-action-bouton-compact" onClick={enregistrer} disabled={etat === 'encours' || etat === 'ok'}>
                {etat === 'ok'
                    ? (tx.photoEnregistree ?? 'Enregistrée ✓')
                    : etat === 'echec'
                        ? (tx.photoEchec ?? 'Échec, réessayer')
                        : (tx.enregistrerPhotoBtn ?? 'Enregistrer')}
            </button>
        </>
    );
};

export default PhotoCourrier;
