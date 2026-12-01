/* src/utils/enregistrerPhoto.ts */
import { Capacitor } from '@capacitor/core';
import { Media } from '@capacitor-community/media';

const ALBUM = 'RealOrNot';

const versDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
        const lecteur = new FileReader();
        lecteur.onload = () => resolve(String(lecteur.result));
        lecteur.onerror = () => reject(lecteur.error);
        lecteur.readAsDataURL(blob);
    });

// Android : album « RealOrNot » de la galerie. iPhone / iPad : feuille de partage (« Enregistrer l'image »).
// Windows, Debian, Mac, navigateur : téléchargement classique.
// Retourne true si la photo est enregistrée, false si c'est la personne qui termine (feuille de partage).
export const enregistrerPhoto = async (blob: Blob, id: string): Promise<boolean> => {
    const nom = `realornot-${id}`;
    if (Capacitor.getPlatform() === 'android') {
        const { path } = await Media.getAlbumsPath();
        // Échoue si l'album existe déjà : sans importance.
        await Media.createAlbum({ name: ALBUM }).catch(() => {});
        await Media.savePhoto({ path: await versDataUrl(blob), albumIdentifier: `${path}/${ALBUM}`, fileName: nom });
        return true;
    }
    const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (appleMobile && typeof navigator.share === 'function') {
        const fichier = new File([blob], `${nom}.jpg`, { type: 'image/jpeg' });
        if (navigator.canShare?.({ files: [fichier] })) {
            try {
                await navigator.share({ files: [fichier] });
            } catch (err) {
                // Feuille de partage refermée : ce n'est pas un échec.
                if ((err as Error).name !== 'AbortError') throw err;
            }
            return false;
        }
    }
    const url = URL.createObjectURL(blob);
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = `${nom}.jpg`;
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
};
