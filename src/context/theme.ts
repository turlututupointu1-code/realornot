import { createContext, useContext } from 'react';
import { Style } from '@capacitor/status-bar';
import { translations } from '../i18n/translations';
import type { Translations } from '../i18n/translations';

// Registre des thèmes : voir le bloc THEMES-AUTO ci-dessous (rien à déclarer à la main).
// THEMES-AUTO (généré par themes-auto.sh) : plus aucune liste à tenir à jour.
// Un thème = un fichier src/styles/<nom>.scss (avec .theme-#{$dossier}) + un dossier src/images/<nom>/ (contenant barre2.webp).
// Ajouter un thème : copier laiton.scss en turlututu.scss (changer $dossier) et le dossier src/images/laiton en turlututu.
// Dans le fichier du thème : --statut-couleur et --statut-style (dark ou light) = barre d'état / de navigation Android.
const cssThemes = import.meta.glob(['../styles/*.scss', '!../styles/base.scss'], { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
const dossiersImages = Object.keys(import.meta.glob('../images/*/barre2.webp'));
export const THEMES: Record<string, { couleur: string; style: Style; dossier?: string }> = (() => {
    const registre: Record<string, { couleur: string; style: Style; dossier?: string }> = {};
    for (const [chemin, css] of Object.entries(cssThemes)) {
        const nom = chemin.replace(/^.*\/([^/]+)\.scss$/, '$1');
        if (!css.includes('.theme-' + nom)) continue;                       // pas un fichier de thème (admin, coque...)
        if (!dossiersImages.some((d) => d.includes('/' + nom + '/'))) continue; // pas de dossier d'images : thème pas prêt
        const couleur = /--statut-couleur:\s*(#[0-9a-fA-F]{3,8})/.exec(css)?.[1] ?? '#1A1A2E';
        const sombre = (/--statut-style:\s*(dark|light)/.exec(css)?.[1] ?? 'dark') === 'dark';
        registre[nom] = { couleur, style: sombre ? Style.Dark : Style.Light };
    }
    return registre;
})();
export type ThemeName = string;

// Style des icônes (claires/sombres) et couleur de fond de la barre de
// statut/navigation Android, pour qu'elles suivent le thème actif. Les
// barres système sont transparentes par défaut (voir styles.xml, edge-to-edge)
// et la WebView affiche sa couleur de fond au travers sur la plupart des
// appareils ; mais certains (MIUI/Xiaomi notamment) ignorent la transparence
// de la barre de navigation et affichent un fond blanc par défaut, d'où la
// couleur forcée explicitement ici en complément.
export const STATUT_PAR_THEME: Record<ThemeName, { couleur: string; style: Style }> =
    Object.fromEntries(
        (Object.entries(THEMES) as [ThemeName, typeof THEMES[ThemeName]][])
            .map(([nom, valeurs]) => [nom, { couleur: valeurs.couleur, style: valeurs.style }])
    ) as Record<ThemeName, { couleur: string; style: Style }>;

// Nom du dossier images/ pour chaque thème (voir themeAssets.ts) - dérivé de
// THEMES : le nom du thème par défaut, sauf si `dossier` est précisé.
export const DOSSIER_PAR_THEME: Record<ThemeName, string> =
    Object.fromEntries(
        (Object.entries(THEMES) as [ThemeName, typeof THEMES[ThemeName]][])
            .map(([nom, valeurs]) => [nom, 'dossier' in valeurs ? valeurs.dossier : nom])
    ) as Record<ThemeName, string>;

export const SUPPORTED_LANGS = Object.keys(translations);

export const detectDefaultLang = (): string => {
    const code = navigator.language.slice(0, 2);
    return SUPPORTED_LANGS.includes(code) ? code : 'fr';
};

export interface ThemeContextValue {
    theme: ThemeName;
    setTheme: (theme: ThemeName) => void;
    lang: string;
    setLang: (lang: string) => void;
}

export const ThemeContext = createContext<ThemeContextValue>({
    theme: 'gothique',
    setTheme: () => {},
    lang: 'fr',
    setLang: () => {},
});

export const useTheme = () => useContext(ThemeContext);

export const useUiLang = (): Translations => {
    const { lang } = useTheme();
    return translations[lang] || translations.fr;
};
