/* src/utils/courrierLocal.ts */
import type { MessageRencontre, ConversationRencontre } from './rencontre';
import { obtenirMessagesRencontre, accuserReceptionRencontre, telechargerPhotoRencontre, envoyerPhotoRencontre, accuserLectureRencontre, lireAccusesRencontre } from './rencontre';

// Courrier entre vrais comptes, côté téléphone : le serveur n'efface un mail ou une photo qu'après avoir reçu l'accusé de réception,
// donc c'est ICI que l'historique est gardé (textes dans localStorage, photos dans IndexedDB).

export interface PreuveRencontre {
    de: string;
    texte: string;
    date: string;
    photo?: string;
}

const MAX_LOCAL = 500;
const MAX_PREUVES = 10;
const cleMessages = (moi: string, autre: string) => `realornot-courrier-${moi}-${autre}`;
const cleIndex = (moi: string) => `realornot-courrier-index-${moi}`;

const lireJson = <T>(cle: string, defaut: T): T => {
    try {
        const brut = localStorage.getItem(cle);
        return brut ? (JSON.parse(brut) as T) : defaut;
    } catch {
        return defaut;
    }
};
const ecrireJson = (cle: string, valeur: unknown) => {
    try {
        localStorage.setItem(cle, JSON.stringify(valeur));
    } catch {
        // Stockage plein ou indisponible : la conversation continue sans être retenue.
    }
};

// --- Photos (IndexedDB : bien plus de place que localStorage) ---------------------------------

const NOM_BASE = 'realornot-courrier';
const MAGASIN = 'photos';

const ouvrirBase = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
        const requete = indexedDB.open(NOM_BASE, 1);
        requete.onupgradeneeded = () => {
            requete.result.createObjectStore(MAGASIN);
        };
        requete.onsuccess = () => resolve(requete.result);
        requete.onerror = () => reject(requete.error);
    });

const transaction = async <T>(mode: IDBTransactionMode, action: (magasin: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const base = await ouvrirBase();
    return new Promise<T>((resolve, reject) => {
        const tx = base.transaction(MAGASIN, mode);
        const requete = action(tx.objectStore(MAGASIN));
        requete.onsuccess = () => resolve(requete.result);
        requete.onerror = () => reject(requete.error);
        tx.oncomplete = () => base.close();
    });
};

export const sauverPhoto = async (id: string, blob: Blob): Promise<void> => {
    await transaction('readwrite', (magasin) => magasin.put(blob, id));
};

export const lirePhoto = async (id: string): Promise<Blob | null> => {
    try {
        const resultat: unknown = await transaction<unknown>('readonly', (magasin) => magasin.get(id));
        return resultat instanceof Blob ? resultat : null;
    } catch {
        return null;
    }
};

export const supprimerPhoto = async (id: string): Promise<void> => {
    try {
        await transaction('readwrite', (magasin) => magasin.delete(id));
    } catch {
        // Rien à supprimer ou base indisponible.
    }
};

// Réduit la photo (1600 px max, JPEG) ; le redessin dans un canvas retire aussi les métadonnées (position GPS...).
export const reduirePhoto = (fichier: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const url = URL.createObjectURL(fichier);
        const image = new Image();
        image.onload = () => {
            const ratio = Math.min(1, 1600 / Math.max(image.width, image.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.width * ratio));
            canvas.height = Math.max(1, Math.round(image.height * ratio));
            const contexte = canvas.getContext('2d');
            URL.revokeObjectURL(url);
            if (!contexte) {
                reject(new Error('Photo illisible.'));
                return;
            }
            contexte.drawImage(image, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Photo illisible.'));
        };
        image.src = url;
    });

const dataUrlVersBlob = async (dataUrl: string): Promise<Blob> => (await fetch(dataUrl)).blob();

const blobVersDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
        const lecteur = new FileReader();
        lecteur.onload = () => resolve(String(lecteur.result));
        lecteur.onerror = () => reject(lecteur.error);
        lecteur.readAsDataURL(blob);
    });

// --- Historique des mails sur le téléphone ------------------------------------------------------

const trier = (liste: MessageRencontre[]): MessageRencontre[] =>
    [...liste].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

export const chargerCourrierLocal = (moi: string, autre: string): MessageRencontre[] =>
    lireJson<MessageRencontre[]>(cleMessages(moi, autre), []);

export const fusionnerCourrier = (anciens: MessageRencontre[], nouveaux: MessageRencontre[]): MessageRencontre[] => {
    const parId = new Map<string, MessageRencontre>();
    anciens.forEach((m) => parId.set(m.id, m));
    nouveaux.forEach((m) => parId.set(m.id, { ...parId.get(m.id), ...m }));
    return trier([...parId.values()]);
};

export const sauverCourrierLocal = (moi: string, autre: string, prenom: string, messages: MessageRencontre[]): void => {
    ecrireJson(cleMessages(moi, autre), trier(messages).slice(-MAX_LOCAL));
    const index = lireJson<Record<string, { prenom: string }>>(cleIndex(moi), {});
    index[autre] = { prenom: prenom || index[autre]?.prenom || autre };
    ecrireJson(cleIndex(moi), index);
};

export const ajouterCourrierLocal = (moi: string, autre: string, prenom: string, message: MessageRencontre): void => {
    sauverCourrierLocal(moi, autre, prenom, fusionnerCourrier(chargerCourrierLocal(moi, autre), [message]));
};

// Efface la conversation de ce téléphone (après un blocage, par exemple).
export const supprimerCourrierLocal = (moi: string, autre: string): void => {
    chargerCourrierLocal(moi, autre).forEach((m) => {
        if (m.photo) void supprimerPhoto(m.id);
    });
    try {
        localStorage.removeItem(cleMessages(moi, autre));
    } catch {
        // Ignoré.
    }
    const index = lireJson<Record<string, { prenom: string }>>(cleIndex(moi), {});
    delete index[autre];
    ecrireJson(cleIndex(moi), index);
};

// --- Accusés : « reçu » (arrivé sur le téléphone de l'autre) et « lu » (ouvert par l'autre) pour mes mails envoyés ---

type EtatCourrier = 'recu' | 'lu';
const rang = (etat?: string): number => (etat === 'lu' ? 2 : etat === 'recu' ? 1 : 0);

const appliquerEtats = (moi: string, liste: MessageRencontre[], etats: Record<string, EtatCourrier>, serveur: MessageRencontre[] = []): MessageRencontre[] =>
    liste.map((m) => {
        if (m.de !== moi) return m;
        let etat: EtatCourrier | undefined = etats[m.id];
        // Ancien mail encore sur le serveur et déjà consulté par l'autre : reçu.
        if (!etat && serveur.some((s) => s.id === m.id && s.lu)) etat = 'recu';
        return etat && rang(etat) > rang(m.etat) ? { ...m, etat } : m;
    });

// Texte à afficher à côté de mes mails envoyés (rien tant que le mail n'est pas arrivé).
export const libelleEtatMail = (etat: string | undefined, tx: Record<string, string | undefined>): string =>
    etat === 'lu' ? (tx.mailEtatLu ?? 'Lu') : etat === 'recu' ? (tx.mailEtatRecu ?? 'Reçu') : '';

// Rafraîchit seulement les accusés (sans toucher aux mails du serveur) : à appeler de temps en temps pendant que la page est ouverte.
export const rafraichirAccuses = async (moi: string, autre: string): Promise<MessageRencontre[]> => {
    const local = chargerCourrierLocal(moi, autre);
    let etats: Record<string, EtatCourrier> = {};
    try {
        etats = await lireAccusesRencontre(autre);
    } catch {
        return local;
    }
    const maj = appliquerEtats(moi, local, etats);
    if (maj.some((m, i) => m !== local[i])) sauverCourrierLocal(moi, autre, '', maj);
    return maj;
};

// « J'ai ouvert ce mail » : prévient l'expéditeur. Si le réseau manque, la demande est gardée et renvoyée à la prochaine synchro.
const cleLectures = (moi: string, autre: string) => `realornot-courrier-lectures-${moi}-${autre}`;
const viderLectures = async (moi: string, autre: string): Promise<void> => {
    const file = lireJson<string[]>(cleLectures(moi, autre), []);
    if (file.length === 0) return;
    try {
        await accuserLectureRencontre(autre, file);
        ecrireJson(cleLectures(moi, autre), []);
    } catch {
        // Renvoyé plus tard.
    }
};
export const notifierLecture = async (moi: string, autre: string, ids: string[]): Promise<void> => {
    ecrireJson(cleLectures(moi, autre), [...new Set([...lireJson<string[]>(cleLectures(moi, autre), []), ...ids])]);
    await viderLectures(moi, autre);
};

// Récupère les mails en attente sur le serveur, les garde sur le téléphone (photos comprises), puis confirme la réception :
// c'est seulement à ce moment que le serveur les efface. Hors connexion : on affiche ce que le téléphone a gardé.
export const synchroniserCourrier = async (moi: string, autre: string, prenom: string): Promise<MessageRencontre[]> => {
    const local = chargerCourrierLocal(moi, autre);
    await viderLectures(moi, autre);
    let serveur: MessageRencontre[];
    try {
        serveur = await obtenirMessagesRencontre(autre);
    } catch {
        return local;
    }
    const aAccuser: string[] = [];
    for (const message of serveur) {
        if (message.a !== moi) continue;
        if (message.photo && !(await lirePhoto(message.id))) {
            try {
                await sauverPhoto(message.id, await telechargerPhotoRencontre(message.photo));
            } catch {
                continue; // photo pas encore gardée : on ne confirme pas, le serveur la garde et on réessaie la prochaine fois
            }
        }
        aAccuser.push(message.id);
    }
    let etats: Record<string, EtatCourrier> = {};
    try {
        etats = await lireAccusesRencontre(autre);
    } catch {
        // Accusés lus la prochaine fois.
    }
    const fusion = appliquerEtats(moi, fusionnerCourrier(local, serveur), etats, serveur);
    sauverCourrierLocal(moi, autre, prenom, fusion);
    if (aAccuser.length > 0) {
        try {
            await accuserReceptionRencontre(autre, aAccuser);
        } catch {
            // Pas confirmé : le serveur les garde, ils seront reconfirmés la prochaine fois (sans doublon, ils ont le même identifiant).
        }
    }
    return fusion;
};

// Envoie une photo (réduite) et la garde sur ce téléphone.
export const envoyerPhotoCourrier = async (moi: string, autre: string, prenom: string, fichier: File): Promise<MessageRencontre> => {
    const dataUrl = await reduirePhoto(fichier);
    const message = await envoyerPhotoRencontre(autre, dataUrl);
    await sauverPhoto(message.id, await dataUrlVersBlob(dataUrl));
    ajouterCourrierLocal(moi, autre, prenom, message);
    return message;
};

// Preuves jointes à un signalement : les derniers messages reçus de la personne signalée (texte + photo).
export const preuvesPourSignalement = async (moi: string, autre: string): Promise<PreuveRencontre[]> => {
    const recus = chargerCourrierLocal(moi, autre).filter((m) => m.de === autre).slice(-MAX_PREUVES);
    const preuves: PreuveRencontre[] = [];
    for (const message of recus) {
        let photo: string | undefined;
        if (message.photo) {
            const blob = await lirePhoto(message.id);
            if (blob) photo = await blobVersDataUrl(blob);
        }
        preuves.push({ de: message.de, texte: message.texte, date: message.date, photo });
    }
    return preuves;
};

// --- Liste des conversations : celles du serveur + celles gardées uniquement sur le téléphone ----

const dateDe = (c: ConversationRencontre): string => String((c as unknown as { date?: string }).date ?? '');

export const fusionnerConversationsLocales = async (
    moi: string,
    serveur: ConversationRencontre[],
    filtrer: (pseudos: string[]) => Promise<string[]>
): Promise<ConversationRencontre[]> => {
    const index = lireJson<Record<string, { prenom: string }>>(cleIndex(moi), {});
    const connus = new Set(serveur.map((c) => c.pseudo));
    const candidats = Object.keys(index).filter((p) => !connus.has(p));
    if (candidats.length === 0) return serveur;
    let valides: string[] = [];
    try {
        valides = await filtrer(candidats); // ni bloquées, ni comptes en attente de suppression
    } catch {
        valides = [];
    }
    const ajouts: ConversationRencontre[] = [];
    for (const pseudo of valides) {
        const liste = chargerCourrierLocal(moi, pseudo);
        const dernier = liste[liste.length - 1];
        if (!dernier) continue;
        ajouts.push({
            pseudo,
            prenom: index[pseudo]?.prenom || pseudo,
            dernierMessage: dernier.texte || '📷',
            dernierDe: dernier.de,
            date: dernier.date,
            nonLus: 0,
        } as unknown as ConversationRencontre);
    }
    return [...serveur, ...ajouts].sort((a, b) => (dateDe(a) < dateDe(b) ? 1 : -1));
};

