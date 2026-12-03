/* src/pages/RencontreConversationPage.tsx */
import IconeTitre from '../components/IconeTitre';
import React, { useEffect, useRef, useState } from 'react';
import * as RouterDom from 'react-router-dom';
import FormeBulle from '../components/FormeBulle';
import NavArrow from '../components/NavArrow';
import { useUiLang, useThemeAssets, BanniereTitre, PageDuBas } from '../communs';
import { chargerPseudo } from '../utils/pseudo';
import ActionsBlocageSignalement from '../components/ActionsBlocageSignalement';
import CarteMail from '../components/CarteMail';
import BoutonDirect from '../components/BoutonDirect';
import type { MessageRencontre } from '../utils/rencontre';
import { envoyerMessageRencontre } from '../utils/rencontre';
import { chargerCourrierLocal, ajouterCourrierLocal, supprimerCourrierLocal, synchroniserCourrier, envoyerPhotoCourrier, preuvesPourSignalement, notifierLecture, rafraichirAccuses, libelleEtatMail } from '../utils/courrierLocal';
import PhotoCourrier from '../components/PhotoCourrier';
import { useBarreCachee } from '../utils/useBarreCachee';

// Conversation avec un vrai compte (voir compteurs_visites.md) - barre de
// saisie fixe collée au clavier, avec les messages dans une boîte blanche
// (voir .rencontre-conversation-box) plutôt que sur le fond du thème. Le
// positionnement de la barre au-dessus du clavier est purement CSS (voir
// .personnage-chat-input-bar dans base.css) : android:windowSoftInputMode
// ="adjustResize" (AndroidManifest.xml) redimensionne déjà réellement la
// fenêtre à l'ouverture du clavier, donc une simple position fixe suffit
// sans recalcul JS de la hauteur du clavier.
const RencontreConversationPage: React.FC = () => {
    const { pseudo: autrePseudo } = RouterDom.useParams<{ pseudo: string }>();
    const location = RouterDom.useLocation();
    const navigate = RouterDom.useNavigate();
    // Transmis par RencontreMessagesPage/RencontreProfilPage (voir leur
    // navigate) - à défaut (arrivée directe sur l'URL, ex. rafraîchissement),
    // affiche le pseudo plutôt que de refaire un appel serveur juste pour ça.
    const autrePrenom = (location.state as { prenom?: string } | null)?.prenom ?? autrePseudo;
    const t = useUiLang();
    const assets = useThemeAssets();
    const [monPseudo] = useState(() => chargerPseudo());
    const barreVisible = useBarreCachee();
    const [messages, setMessages] = useState<MessageRencontre[]>([]);
    const [draft, setDraft] = useState('');
    const [envoiEnCours, setEnvoiEnCours] = useState(false);
    const [chargement, setChargement] = useState(true);
    const [erreur, setErreur] = useState<string | null>(null);
    const chatEndRef = useRef<HTMLDivElement>(null);
    // Mode « courrier » : actif seulement si le thème fournit recu.webp, lu.webp et envoi.webp (sinon : bulles comme avant).
    const imagesMail = assets as unknown as { mailRecu?: string; mailLu?: string; mailEnvoi?: string };
    const modeCourrier = Boolean(imagesMail.mailRecu && imagesMail.mailLu && imagesMail.mailEnvoi);
    const cleLus = `realornot-mails-lus-${monPseudo ?? ''}-${autrePseudo ?? ''}`;
    const [lus, setLus] = useState<string[]>(() => {
        try {
            const brut = localStorage.getItem(cleLus);
            return brut ? (JSON.parse(brut) as string[]) : [];
        } catch {
            return [];
        }
    });
    const [ouverts, setOuverts] = useState<string[]>([]);
    // Suppression « pour moi » : le mail est masqué sur ce téléphone (l'autre personne le garde).
    const cleSupprimes = `realornot-mails-supprimes-${monPseudo ?? ''}-${autrePseudo ?? ''}`;
    const [supprimes, setSupprimes] = useState<string[]>(() => {
        try {
            const brut = localStorage.getItem(cleSupprimes);
            return brut ? (JSON.parse(brut) as string[]) : [];
        } catch {
            return [];
        }
    });
    const [aSupprimer, setASupprimer] = useState<MessageRencontre | null>(null);
    const messagesVisibles = messages.filter((m) => !supprimes.includes(m.id));
    const confirmerSuppression = () => {
        if (!aSupprimer) return;
        const nouveaux = [...supprimes, aSupprimer.id];
        setSupprimes(nouveaux);
        try {
            localStorage.setItem(cleSupprimes, JSON.stringify(nouveaux));
        } catch {
            // Stockage indisponible : la suppression ne sera pas retenue.
        }
        setASupprimer(null);
    };
    // Premier passage sur cet appareil : les mails déjà présents sont considérés comme lus.
    useEffect(() => {
        if (chargement) return;
        try {
            if (localStorage.getItem(cleLus) === null) {
                const ids = messages.filter((m) => m.de !== monPseudo).map((m) => m.id);
                localStorage.setItem(cleLus, JSON.stringify(ids));
                setLus(ids);
            }
        } catch {
            // Stockage indisponible : les mails restent « non lus ».
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chargement]);
    const basculerMail = (m: MessageRencontre) => {
        setOuverts((prev) => (prev.includes(m.id) ? prev.filter((i) => i !== m.id) : [...prev, m.id]));
        if (m.de !== monPseudo && !lus.includes(m.id)) {
            const nouveaux = [...lus, m.id];
            setLus(nouveaux);
            if (autrePseudo) void notifierLecture(monPseudo ?? '', autrePseudo, [m.id]);
            try {
                localStorage.setItem(cleLus, JSON.stringify(nouveaux));
            } catch {
                // Stockage indisponible : l'état « lu » ne sera pas retenu.
            }
        }
    };

    useEffect(() => {
        if (!autrePseudo) return;
        (async () => {
            try {
                setMessages(chargerCourrierLocal(monPseudo ?? '', autrePseudo));
                setMessages(await synchroniserCourrier(monPseudo ?? '', autrePseudo, autrePrenom ?? autrePseudo));
            } catch {
                // Conversation vide en cas d'échec (ex. hors-ligne).
            } finally {
                setChargement(false);
            }
        })();
    }, [autrePseudo]);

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
            const message = await envoyerMessageRencontre(autrePseudo, texte);
            setMessages((prev) => [...prev, message]);
            ajouterCourrierLocal(monPseudo ?? '', autrePseudo, autrePrenom ?? autrePseudo, message);
        } catch (err) {
            setDraft(texte);
            setErreur(err instanceof Error ? err.message : 'Échec de l\'envoi.');
        } finally {
            setEnvoiEnCours(false);
        }
    };

    // Toutes les 10 s, tant que la page est visible : l'autre personne a-t-elle reçu / lu mes mails ?
    useEffect(() => {
        if (!autrePseudo) return undefined;
        const idIntervalle = window.setInterval(async () => {
            if (document.hidden) return;
            setMessages(await rafraichirAccuses(monPseudo ?? '', autrePseudo));
        }, 10000);
        return () => window.clearInterval(idIntervalle);
    }, [autrePseudo, monPseudo]);

    const choisirPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const fichier = e.target.files?.[0];
        e.target.value = '';
        if (!fichier || !autrePseudo || envoiEnCours) return;
        setEnvoiEnCours(true);
        setErreur(null);
        try {
            const message = await envoyerPhotoCourrier(monPseudo ?? '', autrePseudo, autrePrenom ?? autrePseudo, fichier);
            setMessages((prev) => [...prev, message]);
        } catch (err) {
            setErreur(err instanceof Error ? err.message : 'Échec de l\'envoi de la photo.');
        } finally {
            setEnvoiEnCours(false);
        }
    };

    if (chargement) return null;

    return (
        // Même conteneur à deux niveaux que PersonnagePage.tsx
        // (page-content-container personnage-page > personnage-content) -
        // RencontreConversationPage utilisait à tort .personnage-content
        // seule comme racine, ce qui la privait du padding-top/bottom et du
        // padding latéral que .page-content-container/.personnage-page
        // portent normalement (titre collé en haut, bulles sans marge).
        <div className="page-content-container personnage-page rencontre-conversation-page">
            <div className="personnage-content">
            <div className={`barre-haut-collante${barreVisible ? '' : ' barre-haut-cachee'}`}>
<div className="titre-ligne">
<NavArrow direction="back" />
<BanniereTitre texte={`${(t as unknown as Record<string, string | undefined>).mailDe ?? 'Mail de'} ${autrePrenom ?? ''}`}><IconeTitre pseudo={autrePseudo} /></BanniereTitre>
</div>
<div className="rencontre-mail-actions">
            {autrePseudo && (
                <>
<BoutonDirect pseudo={autrePseudo} prenom={autrePrenom ?? autrePseudo} />
<ActionsBlocageSignalement
                pseudo={autrePseudo}
                variante="compact"
                onBloque={() => {
                    supprimerCourrierLocal(monPseudo ?? '', autrePseudo);
                    navigate('/mode-reel/messages', { replace: true });
                }}
                preuves={() => preuvesPourSignalement(monPseudo ?? '', autrePseudo)}
                />
</>
            )}
            </div>
            </div>

                {/* Boîte blanche façon "page" (comme le reste de la section
                    Personne réelle) plutôt que les bulles flottant
                    directement sur le fond du thème, propre aux
                    conversations IA. */}
                <div className="create-box rencontre-conversation-box">
                    <div className="personnage-chat">
                        {modeCourrier
                            ? messagesVisibles.map((message) => (
                                <CarteMail
                                    key={message.id}
                                    message={message}
                                    estMoi={message.de === monPseudo}
                                    lu={lus.includes(message.id)}
                                    ouvert={ouverts.includes(message.id)}
                                    imageRecu={imagesMail.mailRecu as string}
                                    imageLu={imagesMail.mailLu as string}
                                    imageEnvoi={imagesMail.mailEnvoi as string}
                                    onBascule={() => basculerMail(message)}
                                    onSupprimer={() => setASupprimer(message)}
                                />
                            ))
                            : messagesVisibles.map((message) => (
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
<p className="personnage-field-text">{message.texte}</p>
{message.photo && <PhotoCourrier id={message.id} repliable />}
{message.de === monPseudo && libelleEtatMail(message.etat, t as unknown as Record<string, string | undefined>) && (
<span className="mail-etat">{libelleEtatMail(message.etat, t as unknown as Record<string, string | undefined>)}</span>
)}
                                    </div>
                                </div>
                            </div>
                        ))}
                        <div ref={chatEndRef} className="personnage-chat-end" />
                    </div>
                </div>

                {erreur && <p className="compte-erreur-texte">{erreur}</p>}
                {aSupprimer && (
                    <PageDuBas onFermer={() => setASupprimer(null)}>
                        {(fermer) => (
                            <div className="update-prompt-overlay">
                                <div className="update-prompt-box profil-recommencer-confirmation">
                                    <p className="update-prompt-text">{(t as unknown as Record<string, string | undefined>).confirmerSupprimerMail ?? 'Supprimer ce mail ?'}</p>
                                    <div className="update-prompt-actions">
                                        <button type="button" className="update-prompt-btn update-prompt-btn-secondary" onClick={fermer}>
                                            {t.annuler}
                                        </button>
                                        <button type="button" className="update-prompt-btn update-prompt-btn-primary" onClick={confirmerSuppression}>
                                            {(t as unknown as Record<string, string | undefined>).supprimerMailBtn ?? 'Supprimer'}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </PageDuBas>
                )}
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

export default RencontreConversationPage;
