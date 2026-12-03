/* src/pages/RencontrePhotosPage.tsx */
import { useCameraCapture } from '../utils/useCameraCapture';
import CropPhoto from '../components/CropPhoto';
import ZoomBar from '../components/ZoomBar';
import IconeTitre from '../components/IconeTitre';
import React, { useEffect, useState } from 'react';
import * as RouterDom from 'react-router-dom';
import { useUiLang, useThemeAssets, BanniereTitre } from '../communs';
import NavArrow from '../components/NavArrow';
import type { PhotoRencontre } from '../utils/rencontre';
import {
    obtenirMonProfilRencontre,
    supprimerPhotoRencontre,
    definirPhotoPresentationRencontre,
    urlPhotoRencontre,
    ajouterPhotoRencontre,
} from '../utils/rencontre';

const MAX_PHOTOS = 5;

// Page "Mes photos" du profil de rencontre (voir spec_page_photos.md) :
// jusqu'à 5 photos, une définie comme "photo de présentation" (celle
// affichée en priorité). Chaque action (ajout, suppression, changement de
// présentation) est enregistrée immédiatement côté serveur - pas de bouton
// "Enregistrer" séparé, pour éviter un état local qui pourrait diverger de
// ce qui est réellement stocké.
const RencontrePhotosPage: React.FC = () => {
    const t = useUiLang();
    const location = RouterDom.useLocation();
    const navigate = RouterDom.useNavigate();
    // Arrivée juste après le questionnaire (voir RencontrePage.tsx) vs accès
    // volontaire depuis le menu "Mes photos" - message d'accueil différent
    // (voir spec_page_photos.md).
    const premiereVisite = (location.state as { premiereVisite?: boolean } | null)?.premiereVisite === true;
    const [photos, setPhotos] = useState<PhotoRencontre[]>([]);
    const [photoPresentationId, setPhotoPresentationId] = useState<string | null>(null);
    const [chargement, setChargement] = useState(true);
    const [enCours, setEnCours] = useState(false);
    const [erreur, setErreur] = useState<string | null>(null);
    const assets = useThemeAssets();
    // Galerie et caméra ouvertes directement depuis cette page (aucune page intermédiaire).
    const {
        photoACadrer, setPhotoACadrer, photoDepuisCamera,
        cameraActive, flash, plageZoom, niveauZoom,
        ouvrirCamera, fermerCamera, capturerPhoto,
        basculerFlash, basculerCamera, appliquerZoom, choisirDansGalerie,
    } = useCameraCapture();

    useEffect(() => {
        (async () => {
            try {
                const profil = await obtenirMonProfilRencontre();
                // Accès direct depuis le menu "Mes photos" (voir TopBar.tsx)
                // avant d'avoir jamais enregistré le questionnaire une
                // première fois : le profil n'existe pas encore vraiment,
                // on renvoie sur le questionnaire plutôt que de laisser
                // ajouter des photos dans le vide (voir profilEnregistre
                // côté serveur, rencontre_profil_post).
                if (!profil.profilEnregistre) {
                    // Ne pas repasser chargement à false ici : la page ne
                    // doit jamais s'afficher, même brièvement, avant que la
                    // redirection prenne effet. voirQuestionnaire:true (même
                    // drapeau que "Mon profil" dans TopBar.tsx) pour forcer
                    // l'affichage du formulaire plutôt que du message de
                    // bienvenue par défaut - sinon RencontrePage montre la
                    // bienvenue pour tout compte qui n'est pas "fraîchement
                    // créé" cette session, même avec des réponses vides.
                    navigate('/mode-reel', { replace: true, state: { voirQuestionnaire: true } });
                    return;
                }
                setPhotos(profil.photos ?? []);
                setPhotoPresentationId(profil.photoPresentationId ?? null);
                setChargement(false);
            } catch {
                // Silencieux : page utilisable (vide) même si le chargement
                // initial échoue (ex. hors-ligne).
                setChargement(false);
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Case vide de la grille : va chercher directement une photo dans la
    // galerie (pas de choix intermédiaire) - l'appareil photo a son propre
    // bouton dédié juste en dessous de la grille (voir prendrePhoto).
    const ajouterPhotoDepuisGalerie = () => {
        if (enCours || photos.length >= MAX_PHOTOS) return;
        choisirDansGalerie();
    };

    const prendrePhoto = () => {
        if (enCours || photos.length >= MAX_PHOTOS) return;
        ouvrirCamera();
    };

    const choisirPresentation = async (photoId: string) => {
        if (enCours || photoId === photoPresentationId) return;
        setEnCours(true);
        setErreur(null);
        try {
            const data = await definirPhotoPresentationRencontre(photoId);
            setPhotoPresentationId(data.photoPresentationId);
        } catch (err) {
            if (err instanceof Error) setErreur(err.message);
        } finally {
            setEnCours(false);
        }
    };

    const supprimerPhoto = async (photoId: string) => {
        if (enCours) return;
        setEnCours(true);
        setErreur(null);
        try {
            const data = await supprimerPhotoRencontre(photoId);
            setPhotos(data.photos);
            setPhotoPresentationId(data.photoPresentationId);
        } catch (err) {
            if (err instanceof Error) setErreur(err.message);
        } finally {
            setEnCours(false);
        }
    };

    if (chargement) return null;

    const confirmerRecadrage = async (recadree: string) => {
        setPhotoACadrer(null);
        setEnCours(true);
        setErreur(null);
        try {
            const data = await ajouterPhotoRencontre(recadree);
            setPhotos(data.photos);
            setPhotoPresentationId(data.photoPresentationId);
        } catch (err) {
            setErreur(err instanceof Error ? err.message : "Impossible d'ajouter la photo.");
        } finally {
            setEnCours(false);
        }
    };

    if (photoACadrer) {
        return (
            <CropPhoto
                imageSrc={photoACadrer}
                onCancel={async () => {
                    if (photoDepuisCamera) await ouvrirCamera();
                    setPhotoACadrer(null);
                }}
                onConfirm={confirmerRecadrage}
            />
        );
    }

    if (cameraActive) {
        return (
            <div className="camera-overlay">
                <div className="camera-controls-panel">
                    {plageZoom.max > plageZoom.min && (
                        <ZoomBar
                            min={plageZoom.min}
                            max={plageZoom.max}
                            value={niveauZoom}
                            onChange={appliquerZoom}
                            className="camera-zoom-bar"
                        />
                    )}
                    <div className="camera-bottom-row">
                        <button type="button" className="camera-back-app-btn" onClick={fermerCamera} aria-label={t.retour}>
                            <img src={assets.fleche} alt="" className="fleche-icone fleche-retour" />
                        </button>
                        <div className="camera-controls-row">
                            <button type="button" className="camera-btn" onClick={basculerFlash} aria-label={t.flash} data-active={flash !== 'off'}>
                                <img src={assets.flash} alt="" className="camera-btn-icon" />
                            </button>
                            <button type="button" className="camera-capture-btn" onClick={capturerPhoto} aria-label={t.creer}>
                                <img src={assets.capture} alt="" className="camera-capture-btn-icon" />
                            </button>
                            <button type="button" className="camera-btn" onClick={basculerCamera} aria-label={t.basculerCamera}>
                                <img src={assets.basculer} alt="" className="camera-btn-icon" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    const cases = Array.from({ length: MAX_PHOTOS }, (_, i) => photos[i] ?? null);

    const renderCase = (photo: PhotoRencontre | null, cle: string) => {
        if (!photo) {
            return (
                <button
                    type="button"
                    key={cle}
                    className="rencontre-photo-case rencontre-photo-case--vide"
                    onClick={ajouterPhotoDepuisGalerie}
                    disabled={enCours || photos.length >= MAX_PHOTOS}
                >
                    +
                </button>
            );
        }
        const estPresentation = photo.id === photoPresentationId;
        return (
            <div
                key={cle}
                className={`rencontre-photo-case${estPresentation ? ' rencontre-photo-case--presentation' : ''}`}
                onClick={() => choisirPresentation(photo.id)}
            >
                <img src={urlPhotoRencontre(photo)} alt="" />
                <button
                    type="button"
                    className="rencontre-photo-supprimer"
                    onClick={(e) => { e.stopPropagation(); supprimerPhoto(photo.id); }}
                    aria-label={t.supprimerPhotoLabel ?? 'Supprimer'}
                >
                    ✕
                </button>
                {estPresentation && (
                    <div className="rencontre-photo-bandeau">
                        {t.photoPresentationLabel ?? 'Présentation'}
                    </div>
                )}
            </div>
        );
    };

    return (
        <div className="page-content-container create-page rencontre-page rencontre-souspage">
            <div className="titre-ligne">
                <NavArrow direction="back" />
                <BanniereTitre texte={t.mesPhotosTitre ?? 'Mes photos'}><IconeTitre /></BanniereTitre>
            </div>

            <div className="create-box rencontre-bio-box">
                <p className="details-field-label" style={{ textAlign: 'center' }}>
                    {photos.length === 0
                        ? (premiereVisite
                            ? (t.mesPhotosPremiereVisite ?? "Tu n'as pas encore ajouté de photo — montre-toi sous ton meilleur jour !")
                            : (t.mesPhotosGestionVide ?? "Tu n'as pas encore ajouté de photo — montre-toi sous ton meilleur jour !"))
                        : (t.mesPhotosGestionTexte ?? 'Gère tes photos : ajoute, remplace ou change ta photo principale')}
                </p>
            </div>

            <div className="create-box rencontre-bio-box">
                <p className="details-field-label">
                    {t.mesPhotosAide
                        ?? "Touche une case vide pour choisir une photo dans tes fichiers. Touche une photo déjà ajoutée pour la définir comme photo de présentation."}
                </p>
            </div>

            {erreur && <p className="compte-erreur-texte">{erreur}</p>}

            <div className="rencontre-photos-grille rencontre-photos-grille--haut">
                {cases.slice(0, 3).map((photo, i) => renderCase(photo, photo?.id ?? `vide-${i}`))}
            </div>
            <div className="rencontre-photos-grille rencontre-photos-grille--bas">
                {cases.slice(3, 5).map((photo, i) => renderCase(photo, photo?.id ?? `vide-${i + 3}`))}
            </div>

            <button
                type="button"
                className="rencontre-prendre-photo-btn"
                onClick={prendrePhoto}
                disabled={enCours || photos.length >= MAX_PHOTOS}
            >
                {t.prendrePhoto}
            </button>
        </div>
    );
};

export default RencontrePhotosPage;
