/* src/pages/RencontreDirectPage.tsx */
import IconeTitre from '../components/IconeTitre';
import React, { useEffect, useRef, useState } from 'react';
import * as RouterDom from 'react-router-dom';
import FormeBulle from '../components/FormeBulle';
import NavArrow from '../components/NavArrow';
import { useUiLang, useThemeAssets, BanniereTitre } from '../communs';
import { chargerPseudo } from '../utils/pseudo';
import type { EtatAutreDirect, MessageDirect } from '../utils/rencontre';
import { lireDirect, envoyerDirect, quitterDirect, envoyerPhotoDirect } from '../utils/rencontre';
import { reduirePhoto, sauverPhoto } from '../utils/courrierLocal';
import PhotoCourrier from '../components/PhotoCourrier';
import { useBarreCachee } from '../utils/useBarreCachee';
import DirectVideo from '../components/DirectVideo';

// Discussion en direct avec un vrai compte (bouton « Direct » de la conversation par mail).
// Le serveur ne fait que faire passer les messages (salon temporaire en mémoire) : l'historique est gardé ICI, sur le téléphone.
// Même habillage que la conversation par mail (bulles, barre de saisie collée au clavier).
const INTERVALLE_DIRECT_MS = 1500;
const MAX_HISTORIQUE = 300;

const cleHistorique = (moi: string, autre: string) => `realornot-direct-${moi}-${autre}`;

const chargerHistorique = (moi: string, autre: string): MessageDirect[] => {
    try {
        const brut = localStorage.getItem(cleHistorique(moi, autre));
        const liste = brut ? JSON.parse(brut) : [];
        return Array.isArray(liste) ? (liste as MessageDirect[]) : [];
    } catch {
        return [];
    }
};

const sauverHistorique = (moi: string, autre: string, messages: MessageDirect[]) => {
    try {
        localStorage.setItem(cleHistorique(moi, autre), JSON.stringify(messages.slice(-MAX_HISTORIQUE)));
    } catch {
        // Stockage plein ou indisponible : la discussion continue, sans historique.
    }
};

// Ajoute les messages pas déjà connus (le même message peut revenir du serveur après l'envoi ou une reconnexion).
const fusionner = (anciens: MessageDirect[], nouveaux: MessageDirect[]): MessageDirect[] => {
    const connus = new Set(anciens.map((m) => m.id));
    const ajout = nouveaux.filter((m) => !connus.has(m.id));
    return ajout.length > 0 ? [...anciens, ...ajout] : anciens;
};

const RencontreDirectPage: React.FC = () => {
    const { pseudo: autrePseudo } = RouterDom.useParams<{ pseudo: string }>();
    const location = RouterDom.useLocation();
    const t = useUiLang();
    const tx = t as unknown as Record<string, string | undefined>;
    const assets = useThemeAssets();
    const autrePrenom = (location.state as { prenom?: string } | null)?.prenom ?? autrePseudo ?? '';
    const [monPseudo] = useState(() => chargerPseudo());
    const barreVisible = useBarreCachee();
    const [videoActive, setVideoActive] = useState(false);
    const [messages, setMessages] = useState<MessageDirect[]>(() =>
        autrePseudo ? chargerHistorique(chargerPseudo() ?? '', autrePseudo) : []
    );
    const [etatAutre, setEtatAutre] = useState<EtatAutreDirect | null>(null);
    const [connexionPerdue, setConnexionPerdue] = useState(false);
    const [draft, setDraft] = useState('');
    const [envoiEnCours, setEnvoiEnCours] = useState(false);
    const [erreur, setErreur] = useState<string | null>(null);
    const dernierNumero = useRef(0);
    const envoiPhoto = useRef(false);
    const chatEndRef = useRef<HTMLDivElement>(null);

    // Lecture régulière : renouvelle ma présence et récupère les nouveaux messages. En pause quand l'appli est en arrière-plan
    // (l'autre personne me verra « absente un instant », sans message d'erreur, et mes messages l'attendront).
    useEffect(() => {
        if (!autrePseudo) return undefined;
        let annule = false;
        let lectureEnCours = false;
        const lire = async () => {
            if (lectureEnCours) return;
            lectureEnCours = true;
            try {
                const lecture = await lireDirect(autrePseudo, dernierNumero.current);
                if (annule) return;
                // Les photos sont gardées sur le téléphone AVANT d'avancer : c'est ce qui autorise le serveur à les effacer.
                let toutGarde = true;
                const recus: MessageDirect[] = [];
                for (const { donnees, ...message } of lecture.messages) {
                    if (donnees) {
                        try {
                            await sauverPhoto(message.id, await (await fetch(donnees)).blob());
                        } catch {
                            toutGarde = false;
                            continue;
                        }
                    }
                    // Ma photo en cours d'envoi : ajoutée par choisirPhoto, une fois gardée.
                    if (message.photo && message.de === monPseudo && envoiPhoto.current) continue;
                    recus.push(message);
                }
                if (annule) return;
                if (toutGarde) dernierNumero.current = lecture.seq;
                setEtatAutre(lecture.autre);
                setConnexionPerdue(false);
                if (recus.length > 0) setMessages((prev) => fusionner(prev, recus));
            } catch (err) {
                if (annule) return;
                const statut = (err as { status?: number }).status;
                if (statut === 401 || statut === 403 || statut === 404) {
                    setErreur(err instanceof Error ? err.message : 'Discussion impossible.');
                } else {
                    setConnexionPerdue(true);
                }
            } finally {
                lectureEnCours = false;
            }
        };
        const surVisibilite = () => {
            if (!document.hidden) lire();
        };
        const surFermeture = () => quitterDirect(autrePseudo);
        lire();
        const idIntervalle = window.setInterval(() => {
            if (!document.hidden) lire();
        }, INTERVALLE_DIRECT_MS);
        document.addEventListener('visibilitychange', surVisibilite);
        window.addEventListener('pagehide', surFermeture);
        return () => {
            annule = true;
            window.clearInterval(idIntervalle);
            document.removeEventListener('visibilitychange', surVisibilite);
            window.removeEventListener('pagehide', surFermeture);
            quitterDirect(autrePseudo);
        };
    }, [autrePseudo]);

    useEffect(() => {
        if (autrePseudo) sauverHistorique(monPseudo ?? '', autrePseudo, messages);
    }, [messages, monPseudo, autrePseudo]);

    useEffect(() => {
        const idFrame = requestAnimationFrame(() => {
            chatEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
        });
        return () => cancelAnimationFrame(idFrame);
    }, [messages]);

    const handleSend = async () => {
        const texte = draft.trim();
        if (!texte || envoiEnCours || !autrePseudo) return;
        setEnvoiEnCours(true);
        setDraft('');
        setErreur(null);
        try {
            const message = await envoyerDirect(autrePseudo, texte);
            setMessages((prev) => fusionner(prev, [message]));
        } catch (err) {
            setDraft(texte);
            setErreur(err instanceof Error ? err.message : 'Échec de l\'envoi.');
        } finally {
            setEnvoiEnCours(false);
        }
    };

    const choisirPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const fichier = e.target.files?.[0];
        e.target.value = '';
        if (!fichier || !autrePseudo || envoiEnCours) return;
        setEnvoiEnCours(true);
        setErreur(null);
        envoiPhoto.current = true;
        try {
            const dataUrl = await reduirePhoto(fichier);
            const message = await envoyerPhotoDirect(autrePseudo, dataUrl);
            await sauverPhoto(message.id, await (await fetch(dataUrl)).blob());
            setMessages((prev) => fusionner(prev, [message]));
        } catch (err) {
            setErreur(err instanceof Error ? err.message : 'Échec de l\'envoi de la photo.');
        } finally {
            envoiPhoto.current = false;
            setEnvoiEnCours(false);
        }
    };

    // Bandeau d'état : jamais un message d'erreur pour une simple absence.
    let bandeau: string | null = null;
    if (connexionPerdue) {
        bandeau = tx.directConnexion ?? 'Connexion perdue, nouvelle tentative…';
    } else if (etatAutre === 'absent') {
        bandeau = (tx.directAbsent ?? '{prenom} s\'est absenté(e) un instant. Tes messages l\'attendent.').replace('{prenom}', autrePrenom);
    } else if (etatAutre === 'parti') {
        bandeau = (tx.directAttente ?? 'En attente de {prenom}… Tes messages l\'attendent dans la discussion.').replace('{prenom}', autrePrenom);
    }

    return (
        <div className="page-content-container personnage-page rencontre-conversation-page rencontre-direct-page">
            <div className="personnage-content">
                <div className={`barre-haut-collante${barreVisible ? '' : ' barre-haut-cachee'}`}>
<div className="titre-ligne">
<NavArrow direction="back" />
<BanniereTitre texte={`${tx.directTitre ?? 'Direct'} · ${autrePrenom}`}><IconeTitre pseudo={autrePseudo} /></BanniereTitre>
</div>

                {autrePseudo && <DirectVideo key={autrePseudo} pseudo={autrePseudo} prenom={autrePrenom} onActif={setVideoActive} />}

                {bandeau && <p className="rencontre-direct-bandeau">{bandeau}</p>}
            </div>

                <div className={`create-box rencontre-conversation-box${videoActive ? ' rencontre-conversation-box--cachee' : ''}`}>
                    <div className="personnage-chat">
                        {messages.map((message) => (
                            <div
                                key={message.id}
                                className={`personnage-bubble-group${
                                    message.de === monPseudo ? ' personnage-bubble-group-user' : ' personnage-bubble-group-character'
                                }`}
                            >
                                <div className="personnage-bubble-column">
                                    <div
                                        className={`create-box personnage-bubble ${
                                            message.de === monPseudo ? 'personnage-user-box' : 'personnage-salutation-box'
                                        }`}
                                    >
                                        <FormeBulle />
{message.texte && <p className="personnage-field-text">{message.texte}</p>}
{message.photo && <PhotoCourrier id={message.id} repliable />}
                                    </div>
                                </div>
                            </div>
                        ))}
                        <div ref={chatEndRef} className="personnage-chat-end" />
                    </div>
                </div>

                {erreur && <p className="compte-erreur-texte">{erreur}</p>}
            </div>

            <div className="personnage-chat-input-bar">
                <label className="personnage-chat-send rencontre-photo-btn">
                    <img src={assets.appareilphoto} alt="" />
                    <input type="file" accept="image/*" hidden onChange={choisirPhoto} />
                </label>
                <input
                    type="text"
                    className="personnage-chat-input"
                    placeholder={t.ecrireMessage}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleSend(); }}
                    spellCheck={false}
                />
                <button type="button" className="personnage-chat-send" onClick={handleSend} disabled={envoiEnCours}>
                    <img src={assets.fleche} alt="" />
                </button>
            </div>
        </div>
    );
};

export default RencontreDirectPage;

