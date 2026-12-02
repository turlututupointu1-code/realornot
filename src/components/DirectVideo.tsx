/* src/components/DirectVideo.tsx */
import React, { useEffect, useRef, useState } from 'react';
import * as RouterDom from 'react-router-dom';
import { useUiLang, useThemeAssets } from '../communs';
import { SERVER_BASE_URL } from '../config';
import { chargerToken } from '../utils/compte';
import ActionsBlocageSignalement from './ActionsBlocageSignalement';
import '../styles/video-direct.css';

// Vidéo en direct (WebRTC) : image et son vont d'un appareil à l'autre, le serveur ne fait que la mise en relation.
// Rien ne s'allume chez la personne appelée tant qu'elle n'a pas accepté.
interface Relais { urls: string; username: string; credential: string }
interface Appel { id: string; moiAppelant: boolean; offre: string | null; reponse: string | null }

const INTERVALLE_MS = 1500;
const DELAI_CONNEXION_MS = 20000;

const videoPossible = (): boolean =>
    window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia) && typeof RTCPeerConnection !== 'undefined';

// La 4G n'est pas détectable partout (iPhone, PC) : ailleurs on affiche le message de la box.
const enMobile = (): boolean =>
    (navigator as unknown as { connection?: { type?: string } }).connection?.type === 'cellular';

// Attend que les adresses de connexion soient toutes dans la description (3 s au plus).
const descriptionComplete = (pc: RTCPeerConnection): Promise<string> =>
    new Promise((resolve) => {
        let fini = false;
        const finir = () => {
            if (fini) return;
            fini = true;
            resolve(pc.localDescription?.sdp ?? '');
        };
        if (pc.iceGatheringState === 'complete') finir();
        pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') finir(); });
        window.setTimeout(finir, 3000);
    });

const DirectVideo: React.FC<{ pseudo: string; prenom: string; onActif?: (actif: boolean) => void }> = ({ pseudo, prenom, onActif }) => {
    const t = useUiLang();
    const tx = t as unknown as Record<string, string | undefined>;
    const navigate = RouterDom.useNavigate();
    // Images facultatives du thème : sans image, le bouton affiche son texte.
    const images = useThemeAssets() as unknown as Record<string, string | undefined>;
    const contenuBouton = (cle: string, texte: string) =>
        images[cle] ? <img className="video-direct-icone" src={images[cle]} alt="" /> : texte;
    const [actif, setActif] = useState(false);
    const [connecte, setConnecte] = useState(false);
    const [invitation, setInvitation] = useState<Appel | null>(null);
    const [micro, setMicro] = useState(true);
    const [son, setSon] = useState(true);
    const [message, setMessage] = useState<string | null>(null);
    const pcRef = useRef<RTCPeerConnection | null>(null);
    const fluxRef = useRef<MediaStream | null>(null);
    const distantRef = useRef<MediaStream | null>(null);
    const idRef = useRef<string | null>(null);
    const relaisRef = useRef<Relais | null>(null);
    const essai = useRef(0); // change à chaque raccrochage : annule ce qui était en préparation
    const minuterie = useRef<number | undefined>(undefined);
    const videoMoi = useRef<HTMLVideoElement>(null);
    const videoAutre = useRef<HTMLVideoElement>(null);

    const url = `${SERVER_BASE_URL}/rencontre/video/${encodeURIComponent(pseudo)}`;
    const envoyer = async (corps: Record<string, unknown>): Promise<{ id?: string }> => {
        const reponse = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chargerToken()}` },
            body: JSON.stringify(corps),
            keepalive: corps.action === 'fin',
        });
        const data = await reponse.json().catch(() => ({}));
        if (!reponse.ok) throw new Error((data as { error?: string }).error || `Erreur serveur (${reponse.status})`);
        return data as { id?: string };
    };

    // Coupe caméra, micro et connexion, sans toucher à l'affichage.
    const liberer = () => {
        essai.current += 1;
        window.clearTimeout(minuterie.current);
        if (idRef.current) envoyer({ action: 'fin', id: idRef.current }).catch(() => {});
        idRef.current = null;
        pcRef.current?.close();
        pcRef.current = null;
        fluxRef.current?.getTracks().forEach((piste) => piste.stop());
        fluxRef.current = null;
        distantRef.current = null;
    };

    const terminer = (raison: string | null = null) => {
        liberer();
        setActif(false);
        setConnecte(false);
        setInvitation(null);
        setMicro(true);
        setSon(true);
        setMessage(raison);
    };

    const messageEchec = () =>
        enMobile()
            ? (tx.videoEchec4g ?? 'La vidéo ne fonctionne pas en 4G.')
            : (tx.videoEchecBox ?? 'Votre box ne permet pas une connexion vidéo.');
    const messageNavigateur = () =>
        tx.videoNavigateur ?? 'La vidéo ne marche pas sur votre navigateur. Utilisez plutôt l’application pour votre appareil.';

    const surveiller = () => {
        window.clearTimeout(minuterie.current);
        minuterie.current = window.setTimeout(() => terminer(messageEchec()), DELAI_CONNEXION_MS);
    };

    // Allume caméra + micro et prépare la connexion. Retourne null si on a raccroché entre-temps.
    const preparer = async (): Promise<RTCPeerConnection | null> => {
        const numero = essai.current;
        const flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
        if (numero !== essai.current) {
            flux.getTracks().forEach((piste) => piste.stop());
            return null;
        }
        fluxRef.current = flux;
        const relais = relaisRef.current;
        // Avec relais : tout passe par lui (IP cachée). Sans relais : réseau local seulement.
        const pc = new RTCPeerConnection(relais ? { iceServers: [relais], iceTransportPolicy: 'relay' } : { iceServers: [] });
        pcRef.current = pc;
        flux.getTracks().forEach((piste) => pc.addTrack(piste, flux));
        pc.ontrack = (e) => {
            distantRef.current = e.streams[0];
            if (videoAutre.current) videoAutre.current.srcObject = e.streams[0];
        };
        pc.onconnectionstatechange = () => {
            if (pc !== pcRef.current) return;
            if (pc.connectionState === 'connected') {
                window.clearTimeout(minuterie.current);
                setConnecte(true);
            } else if (pc.connectionState === 'failed') {
                terminer(messageEchec());
            }
        };
        return pc;
    };

    const erreurDepart = (err: unknown) => {
        const nom = (err as Error).name;
        terminer(nom === 'NotAllowedError' || nom === 'NotFoundError' || nom === 'NotReadableError'
            ? (tx.videoCamera ?? 'Caméra ou micro indisponible. Vérifiez les autorisations.')
            : (err as Error).message);
    };

    const appeler = async () => {
        if (!videoPossible()) {
            setMessage(messageNavigateur());
            return;
        }
        setMessage(null);
        setActif(true);
        const numero = essai.current;
        try {
            const pc = await preparer();
            if (!pc) return;
            await pc.setLocalDescription(await pc.createOffer());
            const sdp = await descriptionComplete(pc);
            if (numero !== essai.current) return;
            const { id } = await envoyer({ action: 'appel', sdp });
            if (numero !== essai.current) {
                envoyer({ action: 'fin', id }).catch(() => {});
                return;
            }
            idRef.current = id ?? null;
        } catch (err) {
            if (numero === essai.current) erreurDepart(err);
        }
    };

    const accepter = async () => {
        const appel = invitation;
        if (!appel?.offre) return;
        setInvitation(null);
        if (!videoPossible()) {
            envoyer({ action: 'fin', id: appel.id }).catch(() => {});
            setMessage(messageNavigateur());
            return;
        }
        setMessage(null);
        setActif(true);
        idRef.current = appel.id;
        const numero = essai.current;
        try {
            const pc = await preparer();
            if (!pc) return;
            await pc.setRemoteDescription({ type: 'offer', sdp: appel.offre });
            await pc.setLocalDescription(await pc.createAnswer());
            const sdp = await descriptionComplete(pc);
            if (numero !== essai.current) return;
            await envoyer({ action: 'reponse', id: appel.id, sdp });
            surveiller();
        } catch (err) {
            if (numero === essai.current) erreurDepart(err);
        }
    };

    const refuser = () => {
        if (invitation) envoyer({ action: 'fin', id: invitation.id }).catch(() => {});
        setInvitation(null);
    };

    // La lecture régulière passe par une référence pour toujours voir les fonctions à jour.
    const lire = useRef<() => Promise<void>>(async () => {});
    const lectureEnCours = useRef(false);
    lire.current = async () => {
        if (lectureEnCours.current || (document.hidden && !idRef.current)) return;
        lectureEnCours.current = true;
        const idAvant = idRef.current;
        const numero = essai.current;
        try {
            const reponse = await fetch(`${url}?_=${Date.now()}`, {
                headers: { Authorization: `Bearer ${chargerToken()}` },
                cache: 'no-store',
            });
            if (numero !== essai.current) return;
            if (reponse.status === 403 || reponse.status === 404) {
                if (idAvant) terminer(tx.videoFin ?? 'L’appel est terminé.');
                return;
            }
            if (!reponse.ok) return;
            const { appel, relais } = (await reponse.json()) as { appel: Appel | null; relais: Relais | null };
            if (numero !== essai.current) return;
            relaisRef.current = relais;
            if (idRef.current) {
                if (idAvant !== idRef.current) return;
                if (appel?.id !== idRef.current) {
                    terminer(tx.videoFin ?? 'L’appel est terminé.');
                } else if (appel.reponse && pcRef.current?.signalingState === 'have-local-offer') {
                    await pcRef.current.setRemoteDescription({ type: 'answer', sdp: appel.reponse });
                    surveiller();
                }
            } else if (!pcRef.current) {
                setInvitation(appel && !appel.moiAppelant ? appel : null);
            }
        } catch {
            // Réseau coupé un instant : nouvel essai à la prochaine lecture.
        } finally {
            lectureEnCours.current = false;
        }
    };

    const liberation = useRef(liberer);
    liberation.current = liberer;
    useEffect(() => {
        lire.current();
        const idIntervalle = window.setInterval(() => lire.current(), INTERVALLE_MS);
        const surFermeture = () => liberation.current();
        window.addEventListener('pagehide', surFermeture);
        return () => {
            window.clearInterval(idIntervalle);
            window.removeEventListener('pagehide', surFermeture);
            liberation.current();
        };
    }, []);

    // Les balises vidéo n'existent qu'une fois l'appel affiché : on y branche les flux déjà là.
    useEffect(() => {
        if (videoMoi.current && videoMoi.current.srcObject !== fluxRef.current) videoMoi.current.srcObject = fluxRef.current;
        if (videoAutre.current && videoAutre.current.srcObject !== distantRef.current) videoAutre.current.srcObject = distantRef.current;
    });

    // Prévient la page quand la vidéo démarre ou s'arrête (elle cache alors la discussion écrite).
    useEffect(() => {
        onActif?.(actif);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [actif]);

    const basculerMicro = () => {
        fluxRef.current?.getAudioTracks().forEach((piste) => { piste.enabled = !micro; });
        setMicro(!micro);
    };

    const bouton = (cle: string, texte: string, action: () => void) => (
        <button type="button" className={`rencontre-action-bouton-compact${images[cle] ? ' bouton-icone' : ''}`} onClick={action} title={texte} aria-label={texte}>
            {contenuBouton(cle, texte)}
        </button>
    );

    return (
        <div className={`video-direct${actif ? ' video-direct--actif' : ''}`}>
            {/* Même ligne que dans Mail : même place, même taille. */}
            <div className="rencontre-mail-actions">
                {!actif && !invitation && bouton('camera', tx.videoBtn ?? 'Vidéo', appeler)}
                {!actif && invitation && bouton('accepter', tx.videoAccepter ?? 'Accepter', accepter)}
                {!actif && invitation && bouton('refuser', tx.videoRefuser ?? 'Refuser', refuser)}
                {actif && bouton(micro ? 'micro' : 'microCoupe', micro ? (tx.videoMicroBtn ?? 'Micro') : (tx.videoMicroCoupeBtn ?? 'Micro coupé'), basculerMicro)}
                {actif && bouton(son ? 'hautParleur' : 'hautParleurCoupe', son ? (tx.videoHautParleurBtn ?? 'Haut-parleur') : (tx.videoHautParleurCoupeBtn ?? 'Haut-parleur coupé'), () => setSon((s) => !s))}
                {actif && bouton('raccrocher', tx.videoRaccrocher ?? 'Raccrocher', () => terminer())}
                <ActionsBlocageSignalement
                    pseudo={pseudo}
                    variante="compact"
                    onBloque={() => {
                        terminer();
                        navigate('/mode-reel/messages', { replace: true });
                    }}
                />
            </div>
            {!actif && invitation && (
                <p className="rencontre-direct-bandeau">{(tx.videoInvitation ?? '{prenom} propose une vidéo.').replace('{prenom}', prenom)}</p>
            )}
            {message && <p className="compte-erreur-texte">{message}</p>}
            {actif && (
                <>
                    {!connecte && <p className="rencontre-direct-bandeau">{tx.videoAttente ?? 'Connexion vidéo en cours…'}</p>}
                    <div className="create-box video-direct-vues">
                        <video ref={videoAutre} className="video-direct-autre" autoPlay playsInline muted={!son} />
                        <video ref={videoMoi} className="video-direct-moi" autoPlay playsInline muted />
                    </div>
                </>
            )}
        </div>
    );
};

export default DirectVideo;
