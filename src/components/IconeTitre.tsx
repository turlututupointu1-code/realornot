/* src/components/IconeTitre.tsx */
// version-genre
import React, { useEffect, useState } from 'react';
import { useThemeAssets } from '../assets/themeAssets';
import { obtenirMonProfilRencontre, obtenirProfilsRencontre } from '../utils/rencontre';

interface Props {
    // Page des compatibilités : son image. Sinon profil homme / femme :
    // de la personne (pseudo), ou le mien sans pseudo.
    image?: 'compatibilite';
    pseudo?: string;
}

const IconeTitre: React.FC<Props> = ({ image, pseudo }) => {
    const assets = useThemeAssets();
    const [genre, setGenre] = useState<number | null>(null);

    useEffect(() => {
        let annule = false;
        setGenre(null);
        if (image) return undefined;
        (async () => {
            try {
                const profil = pseudo
                    ? (await obtenirProfilsRencontre()).find((p) => p.pseudo === pseudo)
                    : await obtenirMonProfilRencontre();
                if (!annule) setGenre(profil?.reponses?.genre ?? null);
            } catch {
                // Hors-ligne : pas d'icône.
            }
        })();
        return () => {
            annule = true;
        };
    }, [image, pseudo]);

    if (image) return <img src={assets[image]} alt="" className="create-banner-icon" />;
    if (genre === null) return null;
    // Même règle que le menu (TopBar) : positions 0 et 3 -> profil-homme, les autres -> profil-femme.
    return <img src={[0, 3].includes(genre) ? assets.profilHomme : assets.profilFemme} alt="" className="create-banner-icon" />;
};

export default IconeTitre;
