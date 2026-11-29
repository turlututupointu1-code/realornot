#!/bin/bash
# mise-en-page.sh : petit éditeur de MISE EN PAGE, thème par thème, TOUT EN POURCENTAGE (donc identique sur téléphone, tablette et PC).
#   bash mise-en-page.sh      -> ouvre l'éditeur dans le navigateur (http://localhost:8765). Ctrl+C dans le terminal pour l'arrêter.
# Un onglet par élément :
#   Avatar, Icône du titre     : x, y (centre, en % de la barre), taille (% de la largeur de la barre), dx, dy (décalage fin, % de sa taille)
#   Icône des boutons          : mêmes réglages, en % du bouton
#   Texte du titre / des boutons : x, y (centre du texte), largeur de la zone, taille du texte en « cqw » (1 = 1 % de la largeur de la barre / du bouton)
# Réglages écrits par thème dans src/styles/<thème>.scss (entre /* >>> nom */ et /* <<< nom */), lus par UNE règle par élément en fin de
# src/styles/base/_25-titres.scss. Avatar et icône du titre : branchés au lancement (comme avant). Icône / texte des boutons et texte du titre :
# branchés au PREMIER enregistrement de l'onglet (avant, rien ne change dans l'appli) ; les autres thèmes reçoivent alors leurs valeurs
# de départ estimées d'après leurs réglages actuels. Sauvegardes *.bak-avatar-titre (une seule fois). Rebuild ensuite.
cd ~/Documents/Realornot || { echo "⚠️ dossier ~/Documents/Realornot introuvable"; exit 1; }
exec python3 - <<'PY'
import http.server, json, os, re, shutil, sys, threading, subprocess, urllib.parse
ROOT=os.path.expanduser('~/Documents/Realornot')
STY=os.path.join(ROOT,'src','styles'); IMG=os.path.join(ROOT,'src','images')
THEMES=['dentelle','cyberpunk','gothique','givre','gelee','verre-translucide','laiton','relief-doux','onde-vapeur','vert-encapsule']
DEFAUT={'x':10.3,'y':42.2,'taille':9.0,'dx':0.0,'dy':0.0}
PX_REF=27.0   # taille supposée de l'avatar sur un téléphone (px), seulement pour convertir d'anciens décalages en px
OBJETS={
 'avatar':    {'pref':'avatar-titre','cles':['x','y','taille','dx','dy']},
 'icone':     {'pref':'icone-titre','cles':['x','y','taille','dx','dy']},
 'icone_btn': {'pref':'icone-btn','cles':['x','y','taille','dx','dy']},
 'texte_titre':{'pref':'texte-titre','cles':['x','y','largeur','taille']},
 'texte_btn': {'pref':'texte-btn','cles':['x','y','largeur','taille']},
 'fleche':    {'pref':'fleche-titre','cles':['taille','dx','dy']},
 'recherche': {'pref':'recherche','cles':['x','monte','taille']},
}
NOUVEAUX=('icone_btn','texte_titre','texte_btn','fleche','recherche')
COULEURS={'recherche':('.search-bar-wrapper .search-bar.search-bar','.search-bar-wrapper .search-bar.search-bar::placeholder'),
          'texte_titre':('.create-banner-title .create-banner-text.create-banner-text',),
          'texte_btn':('.create-btn-image .create-btn-title.create-btn-title','.create-btn-image .create-btn-caption.create-btn-caption')}   # branchés au premier enregistrement
BORNES={'monte':(-20,40),'x':(-50,150),'y':(-50,150),'taille':(0.5,60),'largeur':(5,150),'dx':(-200,200),'dy':(-200,200)}
for o,d in OBJETS.items():
    d['m1']='/* >>> %s */'%d['pref']; d['m2']='/* <<< %s */'%d['pref']
    d['champs']={k:'--%s-%s'%(d['pref'],k) for k in d['cles']}
    d['unite']={k:('cqw' if (k=='taille' and (o.startswith('texte') or o in('fleche','recherche'))) or k=='monte' else '%') for k in d['cles']}
    d['borne']=BORNES
PX_ICONE=22.0  # taille supposée d'une icône de bouton sur téléphone (px), seulement pour convertir d'anciens décalages en px

def lire(p):
    with open(p,encoding='utf-8') as f: return f.read()
def ecrire(p,t):
    with open(p,'w',encoding='utf-8') as f: f.write(t)
def sauve_une_fois(p):
    if not os.path.exists(p+'.bak-avatar-titre'): shutil.copy2(p,p+'.bak-avatar-titre')

# ---------- 1) adaptation du CSS (une seule fois)
def adapter_css():
    msgs=[]
    f=os.path.join(STY,'base','_17-chat-bulles.scss')
    try: t=lire(f)
    except OSError: return ['⚠️ _17-chat-bulles.scss introuvable : l\'appli ne lira pas les réglages']
    if 'avatar-titre-x' in t: msgs.append('CSS de l\'avatar : déjà adapté')
    else:
        m=re.search(r'(\.personnage-user-avatar-banner-btn,\s*\.profil-conversation-avatar-btn\s*\{)([^{}]*)(\})',t)
        n=t
        ok=bool(m)
        if ok:
            b=m.group(2); b2=b
            for av,ap in ((r'left:\s*10\.3%;','left: var(--avatar-titre-x, 10.3%);'),(r'top:\s*42\.2%;','top: var(--avatar-titre-y, 42.2%);'),(r'width:\s*9%;','width: var(--avatar-titre-taille, 9%);')):
                b2,k=re.subn(av,ap,b2,count=1); ok=ok and k==1
            n=n[:m.start(2)]+b2+n[m.end(2):]
        a1='var(--avatar-profil-dx, var(--icon-profil-dx))'; a2='var(--avatar-profil-dy, var(--icon-profil-dy))'
        if ok and n.count(a1)==1 and n.count(a2)==1:
            n=n.replace(a1,'var(--avatar-titre-dx, '+a1+')').replace(a2,'var(--avatar-titre-dy, '+a2+')')
        else: ok=False
        if ok:
            sauve_une_fois(f); ecrire(f,n); msgs.append('✅ _17-chat-bulles.scss adapté (position, taille, décalage de l\'avatar)')
        else: msgs.append('⚠️ _17-chat-bulles.scss : règle de l\'avatar non reconnue, rien modifié')
    f=os.path.join(STY,'base','_11-page-moi.scss')
    try: t=lire(f)
    except OSError: return msgs+['⚠️ _11-page-moi.scss introuvable']
    a='width: var(--moi-titre-avatar, 34px)'
    if 'avatar-titre-taille' in t: msgs.append('Page Moi : déjà adaptée')
    elif t.count(a)==1:
        sauve_une_fois(f); ecrire(f,t.replace(a,'width: var(--avatar-titre-taille, var(--moi-titre-avatar, 34px))')); msgs.append('✅ _11-page-moi.scss adapté (taille en %)')
    else: msgs.append('⚠️ _11-page-moi.scss : largeur de l\'avatar non reconnue, rien modifié')
    return msgs+adapter_css_icone()

REGLE_ICONE='''/* >>> icone-titre */
// Icône de TOUTES les barres de titre : une seule règle, en pourcentage (réglée par thème avec avatar-icone-titre.sh).
// Remplace les anciens empilements (position de base, +8%/+15%, translate, scale x1.5, cadrage, Vos créations).
//   --icone-titre-x / -y   : centre de l'icône, en % de la largeur / hauteur de la barre
//   --icone-titre-taille   : largeur de l'icône, en % de la largeur de la barre
//   --icone-titre-dx / -dy : décalage fin, en % de la taille de l'icône
body .create-banner-title .create-banner-icon.create-banner-icon {
    position: absolute;
    left: var(--icone-titre-x, 10.3%);
    top: var(--icone-titre-y, 42.2%);
    width: var(--icone-titre-taille, 9%);
    height: auto;
    translate: none;
    scale: none;
    transform: translate(calc(-50% + var(--icone-titre-dx, 0%)), calc(-50% + var(--icone-titre-dy, 0%)));
}
/* <<< icone-titre */
'''
def adapter_css_icone():
    f=os.path.join(STY,'base','_25-titres.scss')
    try: t=lire(f)
    except OSError: return ['⚠️ _25-titres.scss introuvable (lance d\'abord titres-fichier.sh) : l\'icône ne lira pas les réglages']
    if '>>> icone-titre' in t: return ['Icône : règle CSS déjà en place']
    sauve_une_fois(f); ecrire(f,t.rstrip('\n')+'\n\n'+REGLE_ICONE)
    return ['✅ _25-titres.scss : règle unique pour l\'icône du titre ajoutée']

# ---------- 2) lecture / écriture des réglages d'un thème
def valeur_nombre(txt,nom):
    m=re.search(r'^[ \t]*'+re.escape(nom)+r':\s*(-?[\d.]+)(px|%|cqw)?',txt,re.M)
    return (float(m.group(1)),m.group(2)) if m else None
def depart_valeurs(nom,obj,t):
    """Valeurs de départ estimées d'après les réglages actuels du thème (fichier scss lu : t)."""
    def nb(nomvar,defaut=None):
        r=valeur_nombre(t,nomvar); return r
    if obj=='avatar':
        v=dict(DEFAUT)
        for k,anciens in (('dx',('--avatar-profil-dx','--icon-profil-dx')),('dy',('--avatar-profil-dy','--icon-profil-dy'))):
            for a in anciens:
                r=nb(a)
                if r: v[k]=round(r[0]/PX_REF*100,1) if r[1]=='px' else r[0]; break
        return v
    if obj=='icone': return lire_theme(nom,'avatar')[0]
    if obj=='icone_btn':
        v={'x':10.3,'y':42.2,'taille':7.5,'dx':0.0,'dy':0.0}
        for k,a in (('dx','--btn-icone-dx'),('dy','--btn-icone-dy')):
            r=nb(a)
            if r: v[k]=round(r[0]/PX_ICONE*100,1) if r[1]=='px' else r[0]
        return v
    if obj=='recherche':
        v={'x':15.0,'monte':5.0,'taille':4.8}   # barre supposée ~300 px : 0,9em = 14 px
        hb=nb('--search-bar-padding-bottom'); ht=nb('--search-bar-padding-top')
        if hb and hb[1]=='px': v['monte']=round((hb[0]-(ht[0] if ht and ht[1]=='px' else 8))/300*100,1)
        pl=nb('--search-bar-padding-left')
        if pl and pl[1]=='%': v['x']=pl[0]
        return v
    if obj=='fleche':
        v={'taille':8.6,'dx':0.0,'dy':0.0}   # 30 px sur une ligne de titre d'environ 350 px
        r=nb('--nav-arrow-height')
        if r and r[1]=='px': v['taille']=round(r[0]/350*100,1)
        return v
    if obj=='texte_btn': return {'x':55.75,'y':41.0,'largeur':74.5,'taille':4.0}
    if obj=='texte_titre':
        pg=nb('--creer-titre-pad-gauche'); pd=nb('--creer-titre-pad-droite'); ec=nb('--creer-titre-echelle'); tp=nb('--titre-taille')
        pg=pg[0] if pg else 8.0; pd=pd[0] if pd else 8.0; ec=ec[0] if ec else 0.85; tp=tp[0] if tp and tp[1]=='px' else 20.0
        return {'x':round((pg+100-pd)/2,1),'y':50.0,'largeur':round(100-pg-pd,1),'taille':round(tp*ec/3,1)}  # barre supposée ~300 px sur téléphone
    return {}
def lire_theme(nom,obj='avatar'):
    f=os.path.join(STY,nom+'.scss'); t=lire(f); O=OBJETS[obj]
    m=re.search(re.escape(O['m1'])+r'(.*?)'+re.escape(O['m2']),t,re.S)
    v=depart_valeurs(nom,obj,t); regle=False
    if m:
        regle=True
        for k,var in O['champs'].items():
            r=valeur_nombre(m.group(1),var)
            if r: v[k]=r[0]
    return v,regle
def ecrire_theme(nom,v,obj='avatar'):
    f=os.path.join(STY,nom+'.scss'); t=lire(f); O=OBJETS[obj]; ch=O['champs']
    corps=''.join('  %s: %s%s;\n'%(ch[k],('%g'%round(float(v[k]),2)),O['unite'][k]) for k in O['cles'])
    bloc='  '+O['m1']+'\n'+corps+'  '+O['m2']+'\n'
    if O['m1'] in t:
        n=re.sub(r'[ \t]*'+re.escape(O['m1'])+r'.*?'+re.escape(O['m2'])+r'\n?',lambda _:bloc,t,count=1,flags=re.S)
    else:
        m=re.search(r'^[ \t]*--wallpaper:',t,re.M)
        if not m: raise ValueError('ancre --wallpaper introuvable dans %s.scss'%nom)
        n=t[:m.start()]+bloc+t[m.start():]
    sauve_une_fois(f); ecrire(f,n)
REGLES={
'icone_btn':'''/* >>> icone-btn */
// Icône à gauche des boutons-images : une seule règle, en pourcentage (réglée par thème avec mise-en-page.sh).
//   --icone-btn-x / -y : centre, en % de la largeur / hauteur du bouton ; --icone-btn-taille : largeur en % du bouton ; -dx / -dy : décalage fin en % de l'icône
body .create-btn-image .create-banner-icon.create-banner-icon {
    position: absolute;
    left: var(--icone-btn-x, 10.3%);
    top: var(--icone-btn-y, 42.2%);
    width: var(--icone-btn-taille, 7.5%);
    height: auto;
    translate: none;
    scale: none;
    transform: translate(calc(-50% + var(--icone-btn-dx, var(--btn-icone-dx, 0%))), calc(-50% + var(--icone-btn-dy, var(--btn-icone-dy, 0%))));
}
/* <<< icone-btn */
''',
'texte_btn':'''/* >>> texte-btn */
// Texte des boutons-images : zone de texte et taille proportionnelles au bouton (1cqw = 1 % de la largeur du bouton).
//   --texte-btn-x / -y : centre du texte, en % du bouton ; --texte-btn-largeur : largeur de la zone ; --texte-btn-taille : taille du texte (cqw)
body .create-btn-image { container-type: inline-size; }
body .create-btn-image .create-btn-caption.create-btn-caption {
    left: var(--texte-btn-x, 55.75%);
    top: var(--texte-btn-y, 41%);
    right: auto;
    bottom: auto;
    width: var(--texte-btn-largeur, 74.5%);
    height: auto;
    transform: translate(-50%, -50%);
}
body .create-btn-image .create-btn-title.create-btn-title {
    font-size: var(--texte-btn-taille, 4cqw);
}
/* <<< texte-btn */
''',
'texte_titre':'''/* >>> texte-titre */
// Texte de TOUS les titres (barres de page et barre du haut) : zone et taille proportionnelles à la barre (1cqw = 1 % de sa largeur).
//   --texte-titre-x / -y : centre du texte, en % de la barre ; --texte-titre-largeur : largeur de la zone ; --texte-titre-taille : taille (cqw)
body .create-banner-title { container-type: inline-size; width: 100%; }
body .create-banner-title .create-banner-text.create-banner-text {
    left: var(--texte-titre-x, 50%);
    top: var(--texte-titre-y, 50%);
    right: auto;
    bottom: auto;
    width: var(--texte-titre-largeur, 80%);
    height: auto;
    padding: 0;
    box-sizing: border-box;
    white-space: normal;
    transform: translate(-50%, -50%);
    font-size: var(--texte-titre-taille, 6cqw);
}
/* <<< texte-titre */
'''}
REGLES['recherche']='''/* >>> recherche */
// Texte de la barre de recherche (mot « Recherche » et texte tapé), proportionnel à la barre (réglé par thème avec mise-en-page.sh).
//   --recherche-x : début du texte, en % de la largeur ; --recherche-monte : monte le texte (cqw, 1 = 1 % de la largeur) ; --recherche-taille : taille (cqw)
body .search-bar-wrapper { container-type: inline-size; }
body .search-bar-wrapper .search-bar.search-bar {
    padding-left: var(--recherche-x, 15%);
    padding-top: 0;
    padding-bottom: var(--recherche-monte, 5cqw);
    font-size: var(--recherche-taille, 4.8cqw);
}
body .search-bar-wrapper .search-bar.search-bar::placeholder { font-size: inherit; }
/* <<< recherche */
'''
REGLES['fleche']='''/* >>> fleche-titre */
// Flèche retour de la ligne de titre : taille en % de la largeur de la ligne (1cqw = 1 %), décalage fin en % de sa taille.
//   --fleche-titre-taille / -dx / -dy (réglés par thème avec mise-en-page.sh)
body .titre-ligne { container-type: inline-size; }
body .titre-ligne .nav-arrow-btn img.fleche-icone.fleche-icone {
    width: var(--fleche-titre-taille, 8.6cqw);
    height: auto;
    transform: translate(var(--fleche-titre-dx, 0%), var(--fleche-titre-dy, 0%)) scaleX(-1);
}
body .titre-ligne .nav-arrow-btn.nav-arrow-continue img.fleche-icone.fleche-icone { transform: translate(var(--fleche-titre-dx, 0%), var(--fleche-titre-dy, 0%)); }
/* <<< fleche-titre */
'''
def theme_sel(n): return '.theme-'+n
def lire_couleur(n,obj):
    if obj not in COULEURS: return None
    try: t=lire(os.path.join(STY,'base','_25-titres.scss'))
    except OSError: return None
    m=re.search(r'/\* >>> couleur-%s-%s \*/.*?color:\s*(#[0-9a-fA-F]{6})'%(obj,re.escape(n)),t,re.S)
    return m.group(1) if m else None
def ecrire_couleur(n,obj,col):
    f=os.path.join(STY,'base','_25-titres.scss'); t=lire(f)
    m1='/* >>> couleur-%s-%s */'%(obj,n); m2='/* <<< couleur-%s-%s */'%(obj,n)
    motif=re.compile(r'\n?'+re.escape(m1)+r'.*?'+re.escape(m2)+r'\n?',re.S)
    t=motif.sub('\n',t)
    if col:
        sels=',\n'.join('%s %s'%(theme_sel(n),x) for x in COULEURS[obj])
        t=t.rstrip('\n')+'\n\n'+m1+'\n'+sels+' { color: '+col+'; }\n'+m2+'\n'
    sauve_une_fois(f); ecrire(f,t)
def image_recherche(nom):
    d=os.path.join(IMG,nom)
    if not os.path.isdir(d): return None
    for x in sorted(os.listdir(d)):
        if os.path.splitext(x)[0].lower()=='recherche' and x.lower().endswith(('.webp','.png')): return os.path.join(d,x)
    return None
def image_fleche(nom):
    d=os.path.join(IMG,nom)
    if not os.path.isdir(d): return None
    for x in sorted(os.listdir(d)):
        if os.path.splitext(x)[0].lower()=='fleche' and x.lower().endswith(('.webp','.png')): return os.path.join(d,x)
    return None
def activer(obj):
    """Premier enregistrement d'un nouvel onglet : règle CSS en fin de _25-titres.scss + valeurs de départ dans les autres thèmes."""
    msgs=[]
    f=os.path.join(STY,'base','_25-titres.scss')
    try: t=lire(f)
    except OSError: raise ValueError('_25-titres.scss introuvable (lance d\'abord titres-fichier.sh)')
    if OBJETS[obj]['m1'] not in t:
        sauve_une_fois(f); ecrire(f,t.rstrip('\n')+'\n\n'+REGLES[obj]); msgs.append('règle CSS ajoutée à _25-titres.scss')
    for n in THEMES:
        if not os.path.exists(os.path.join(STY,n+'.scss')): continue
        v,regle=lire_theme(n,obj)
        if not regle: ecrire_theme(n,v,obj); msgs.append(n)
    return msgs
def initialiser_icones():
    """Premier lancement : chaque thème sans bloc icône reçoit les valeurs de son avatar."""
    faits=[]
    for n in THEMES:
        if not os.path.exists(os.path.join(STY,n+'.scss')): continue
        v,regle=lire_theme(n,'icone')
        if not regle:
            try: ecrire_theme(n,v,'icone'); faits.append(n)
            except Exception as e: faits.append('⚠️ %s : %s'%(n,e))
    return faits
def image_icone(nom):
    d=os.path.join(IMG,nom)
    if not os.path.isdir(d): return None
    for pref in ('icone','icon','palette'):
        for x in sorted(os.listdir(d)):
            if x.lower().startswith(pref) and x.lower().endswith(('.webp','.png')): return os.path.join(d,x)
    return None
def image_barre(nom):
    d=os.path.join(IMG,nom)
    if not os.path.isdir(d): return None
    fichiers=sorted(os.listdir(d))
    for pref in ('titre','barre','banni'):
        for x in fichiers:
            if x.lower().startswith(pref) and x.lower().endswith(('.webp','.png','.jpg','.jpeg')): return os.path.join(d,x)
    return None
def image_bouton(nom):
    """Image des boutons-images : barre2 (assets.barre2, comme dans CreatePhoto), sinon barre1."""
    d=os.path.join(IMG,nom)
    if not os.path.isdir(d): return None
    for stem in ('barre2','barre1'):
        for x in sorted(os.listdir(d)):
            if os.path.splitext(x)[0].lower()==stem and x.lower().endswith(('.webp','.png')): return os.path.join(d,x)
    return None
def polices():
    """@font-face des polices @fontsource de l'appli (node_modules), pour que l'aperçu du texte soit fidèle."""
    css=[]; fichiers={}
    try: app=lire(os.path.join(ROOT,'src','App.tsx'))
    except OSError: return '',{}
    for slug,poids in re.findall(r"@fontsource/([\w-]+)/(\d+)\.css",app):
        p=os.path.join(ROOT,'node_modules','@fontsource',slug,'files','%s-latin-%s-normal.woff2'%(slug,poids))
        if os.path.exists(p):
            cle='%s-%s'%(slug,poids); fichiers[cle]=p
            css.append("@font-face{font-family:'%s';font-weight:%s;font-style:normal;src:url('/font/%s')}"%(' '.join(w.capitalize() for w in slug.split('-')),poids,cle))
    return '\n'.join(css),fichiers
FONT_CSS,FONT_FICHIERS=polices()
def style_titre(nom):
    t=lire(os.path.join(STY,nom+'.scss')); r={}
    for k,var in (('police','--titre-police'),('graisse','--titre-graisse'),('espace','--titre-espace'),('ombre','--titre-ombre')):
        m=re.search(r'^[ \t]*'+var+r':\s*([^;]+);',t,re.M); r[k]=m.group(1).strip() if m else ''
    return r
def ratio(p):
    try:
        from PIL import Image
        w,h=Image.open(p).size; return round(w/h,3)
    except Exception: return 6.0

# ---------- 3) serveur
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def rep(self,code,corps,ct='application/json'):
        if isinstance(corps,(dict,list)): corps=json.dumps(corps).encode()
        elif isinstance(corps,str): corps=corps.encode()
        self.send_response(code); self.send_header('Content-Type',ct); self.send_header('Content-Length',str(len(corps))); self.send_header('Cache-Control','no-store'); self.end_headers(); self.wfile.write(corps)
    def do_GET(self):
        p=urllib.parse.urlparse(self.path).path
        if p=='/': return self.rep(200,PAGE,'text/html; charset=utf-8')
        if p=='/api/themes':
            res=[]
            for n in THEMES:
                if not os.path.exists(os.path.join(STY,n+'.scss')): continue
                im=image_barre(n); ic=image_icone(n); bt=image_bouton(n); fl=image_fleche(n); rc=image_recherche(n)
                e={'nom':n,'image':('/img/'+n) if im else None,'image_icone':('/ico/'+n) if ic else None,'image_bouton':('/btn/'+n) if bt else None,'image_fleche':('/fle/'+n) if fl else None,'image_recherche':('/rec/'+n) if rc else None,'ratio_recherche':ratio(rc) if rc else 6.0,
                   'ratio':ratio(im) if im else 6.0,'ratio_bouton':ratio(bt) if bt else 3.5,'style':style_titre(n)}
                for o in OBJETS:
                    v,r=lire_theme(n,o); e[o]={'valeurs':v,'regle':r,'couleur':lire_couleur(n,o)}
                res.append(e)
            return self.rep(200,{'themes':res,'css':CSS_MSGS,'police_css':FONT_CSS})
        if p.startswith('/font/'):
            f=FONT_FICHIERS.get(p[6:])
            if not f: return self.rep(404,'introuvable','text/plain')
            with open(f,'rb') as fh: return self.rep(200,fh.read(),'font/woff2')
        if p[:5] in ('/img/','/ico/','/btn/','/fle/','/rec/'):
            n=p[5:]
            im=({'/img/':image_barre,'/ico/':image_icone,'/btn/':image_bouton,'/fle/':image_fleche,'/rec/':image_recherche}[p[:5]](n)) if n in THEMES else None
            if not im: return self.rep(404,'introuvable','text/plain')
            ct={'.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg'}[os.path.splitext(im)[1].lower()]
            with open(im,'rb') as f: return self.rep(200,f.read(),ct)
        self.rep(404,'introuvable','text/plain')
    def do_POST(self):
        try:
            d=json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))))
            obj=d.get('objet','avatar')
            if obj not in OBJETS: raise ValueError('objet inconnu')
            v={}
            for k in OBJETS[obj]['cles']:
                lo,hi=BORNES[k]; v[k]=max(lo,min(hi,float(d['valeurs'][k])))
            cibles=THEMES if self.path=='/api/enregistrer-tous' else [d['theme']]
            faits=[]; infos=[]
            for n in cibles:
                if n not in THEMES: raise ValueError('thème inconnu')
            if obj in NOUVEAUX: infos=activer(obj)
            for n in cibles:
                ecrire_theme(n,v,obj); faits.append(n)
            if obj in COULEURS and 'couleur' in d:
                col=d['couleur']
                if col and not re.fullmatch(r'#[0-9a-fA-F]{6}',col): raise ValueError('couleur invalide')
                for n in cibles: ecrire_couleur(n,obj,col or None)
            self.rep(200,{'ok':True,'themes':faits,'infos':infos})
        except Exception as e:
            self.rep(400,{'ok':False,'erreur':str(e)})

PAGE=r'''<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mise en page en pourcentage</title>
<style id="polices"></style>
<style>
:root{--bg:#f4f1ec;--fg:#2b2622;--card:#fff;--ligne:#d8d0c4;--acc:#7a4fd1}
@media (prefers-color-scheme:dark){:root{--bg:#1d1a17;--fg:#ece6dd;--card:#2a2622;--ligne:#4a423a;--acc:#a98af0}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px system-ui,sans-serif}
main{max-width:980px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:4px 0 12px}
.ligne{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
select,button{font:inherit;padding:7px 12px;border:1px solid var(--ligne);border-radius:8px;background:var(--card);color:var(--fg)}
button.p{background:var(--acc);color:#fff;border-color:var(--acc)}button{cursor:pointer}
.reglages{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-bottom:14px}
.reg{background:var(--card);border:1px solid var(--ligne);border-radius:10px;padding:10px}
.reg b{display:block;margin-bottom:2px}.reg small{display:block;opacity:.7;margin-bottom:6px}
.reg div{display:flex;gap:8px;align-items:center}.reg input[type=range]{flex:1}.reg input[type=number]{width:74px;padding:5px;border:1px solid var(--ligne);border-radius:6px;background:var(--card);color:var(--fg)}
.apercus{display:flex;flex-direction:column;gap:14px}
.ap{background:var(--card);border:1px solid var(--ligne);border-radius:10px;padding:10px}
.ap h3{margin:0 0 8px;font-size:14px;font-weight:600}
.barre{position:relative;container-type:inline-size;background:repeating-linear-gradient(45deg,#c8c0b6,#c8c0b6 8px,#d6cfc6 8px,#d6cfc6 16px)}
.barre img.fond{display:block;width:100%;height:auto}
.av{position:absolute;border-radius:50%;box-sizing:border-box;border:1.5px solid #fff;background:radial-gradient(circle at 50% 38%,#e8b89a 0 30%,#7a5a48 31% 100%);box-shadow:0 0 0 1px rgba(0,0,0,.35)}
.av.ic{border-radius:12%;background:linear-gradient(135deg,#f0c35a,#d1592f)}
.txt{position:absolute;text-align:center;color:#fff;line-height:1.15;transform:translate(-50%,-50%);outline:1px dashed rgba(255,255,0,.7)}
.txt.pale{outline:none;opacity:.55}
#msg{min-height:22px;margin:8px 0}.ok{color:#1d8a3d}.ko{color:#c0392b}
.note{opacity:.75;font-size:13px}
</style></head><body><main>
<h1>Mise en page — tout en pourcentage <small style="opacity:.6;font-weight:400">(v7 : 7 onglets, dont Recherche)</small></h1>
<div class="ligne"><label>Graphisme : <select id="theme"></select></label><span id="etat" class="note"></span></div>
<div class="ligne" id="onglets"></div>
<div class="reglages" id="reglages"></div>
<div class="reg" id="couleurbox" style="display:none;margin-bottom:14px"><b>Couleur du texte</b><small>Décoché : l'appli garde la couleur actuelle du thème (l'aperçu est alors en blanc, à titre indicatif).</small><div><label><input type="checkbox" id="couleur-on"> Changer la couleur de ce thème</label> <input type="color" id="couleur" value="#ffffff"></div></div>
<div class="ligne">
 <button class="p" id="save">Enregistrer ce thème</button>
 <button id="tous">Appliquer ces valeurs aux 10 thèmes</button>
 <button id="depart">Valeurs de départ</button>
 <button id="copie" style="display:none">Reprendre les valeurs de l'avatar</button>
</div>
<div id="msg"></div>
<div class="apercus" id="apercus"></div>
<p class="note">Les trois aperçus montrent la <b>même</b> barre (ou le même bouton) à trois largeurs. Si l'élément est au même endroit dans les trois, il le sera sur téléphone, tablette et PC. Pour les textes, « cqw » = 1 % de la largeur de la barre ou du bouton : le texte grandit et rétrécit avec elle. Largeurs d'aperçu indicatives (300 / 480 / 700 px).</p>
</main>
<script>
const POS=[
 ['x','Position horizontale','% de la largeur (centre)',0,100,0.1,'%'],
 ['y','Position verticale','% de la hauteur (centre)',0,100,0.1,'%']];
const FIN=[
 ['taille','Taille','% de la largeur',1,40,0.1,'%'],
 ['dx','Décalage fin horizontal','% de sa taille (+ = droite)',-60,60,0.5,'%'],
 ['dy','Décalage fin vertical','% de sa taille (+ = bas)',-60,60,0.5,'%']];
const TXT=[
 ['largeur','Largeur de la zone de texte','% de la largeur',10,100,0.5,'%'],
 ['taille','Taille du texte','cqw = 1 % de la largeur',1,15,0.1,'cqw']];
const ONGLETS={
 avatar:{nom:'Avatar',cible:'barre',champs:[...POS,...FIN]},
 icone:{nom:'Icône du titre',cible:'barre',champs:[...POS,...FIN]},
 icone_btn:{nom:'Icône des boutons',cible:'bouton',champs:[...POS,...FIN]},
 texte_titre:{nom:'Texte du titre',cible:'barre',champs:[...POS,...TXT]},
 texte_btn:{nom:'Texte des boutons',cible:'bouton',champs:[...POS,...TXT]},
 recherche:{nom:'Recherche',cible:'recherche',champs:[['x','Début du texte','% de la largeur de la barre',0,60,0.1,'%'],['monte','Monter le texte','cqw (+ = plus haut)',-10,15,0.1,'cqw'],['taille','Taille du texte','cqw = 1 % de la largeur',1,10,0.1,'cqw']]},
 fleche:{nom:'Flèche retour',cible:'barre',champs:[['taille','Taille','cqw = 1 % de la largeur de la ligne de titre',2,20,0.1,'cqw'],FIN[1],FIN[2]]}};
const LARG=[['Téléphone',300],['Tablette',480],['PC',700]];
let T=[],cur=null,depart=null,OBJ='avatar',COUL=null;
const AVEC_COULEUR=['texte_titre','texte_btn','recherche'];
const $=s=>document.querySelector(s);
function msg(t,ok){const m=$('#msg');m.textContent=t;m.className=ok?'ok':'ko'}
function themeCourant(){return T.find(t=>t.nom===$('#theme').value)}
function posiTxt(el,v){el.style.left=v.x+'%';el.style.top=v.y+'%';el.style.width=v.largeur+'%';el.style.fontSize=v.taille+'cqw'}
function styleTxt(el,st){el.style.color=COUL||'#fff';el.style.fontFamily=st.police||'inherit';el.style.fontWeight=st.graisse||'700';el.style.letterSpacing=st.espace||'normal';el.style.textShadow=st.ombre&&st.ombre!=='none'?st.ombre:'0 1px 2px rgba(0,0,0,.7)'}
function icone(t,v){let e;
 if(t.image_icone){e=document.createElement('img');e.src=t.image_icone;e.style.height='auto'}
 else{e=document.createElement('div');e.className='av ic';e.style.aspectRatio='1'}
 e.style.position='absolute';e.style.left=v.x+'%';e.style.top=v.y+'%';e.style.width=v.taille+'%';
 e.style.transform='translate(calc(-50% + '+v.dx+'%), calc(-50% + '+v.dy+'%))';return e}
function dessiner(){
 const t=themeCourant(),O=ONGLETS[OBJ],bouton=O.cible==='bouton',rech=O.cible==='recherche';const a=$('#apercus');a.innerHTML='';
 for(const [nom,w] of LARG){
  const d=document.createElement('div');d.className='ap';
  d.innerHTML='<h3>'+nom+' (~'+w+' px)</h3>';
  const b=document.createElement('div');b.className='barre';b.style.width=((bouton||rech)?Math.round(w*0.8):w)+'px';b.style.maxWidth='100%';
  const src=bouton?t.image_bouton:(rech?t.image_recherche:t.image);
  if(src){const i=document.createElement('img');i.className='fond';i.src=src;b.appendChild(i)}else{b.style.aspectRatio=bouton?t.ratio_bouton:(rech?t.ratio_recherche:t.ratio)}
  const val=o=>o===OBJ?cur:t[o].valeurs;
  const titreTxt=(pale)=>{const x=document.createElement('div');x.className='txt'+(pale?' pale':'');styleTxt(x,t.style);posiTxt(x,val('texte_titre'));x.textContent='Mon titre de page';return x};
  if(OBJ==='avatar'){const v=document.createElement('div');v.className='av';v.style.aspectRatio='1';v.style.left=cur.x+'%';v.style.top=cur.y+'%';v.style.width=cur.taille+'%';
   v.style.transform='translate(calc(-50% + '+cur.dx+'%), calc(-50% + '+cur.dy+'%))';b.appendChild(v);b.appendChild(titreTxt(true))}
  else if(OBJ==='icone'){b.appendChild(icone(t,cur));b.appendChild(titreTxt(true))}
  else if(OBJ==='icone_btn'){b.appendChild(icone(t,cur));const x=document.createElement('div');x.className='txt pale';styleTxt(x,t.style);posiTxt(x,val('texte_btn'));x.textContent='Créer le personnage';b.appendChild(x)}
  else if(OBJ==='texte_btn'){b.appendChild(icone(t,val('icone_btn')));const x=document.createElement('div');x.className='txt';styleTxt(x,t.style);posiTxt(x,cur);x.textContent='Créer le personnage';b.appendChild(x)}
  else if(OBJ==='texte_titre'){b.appendChild(icone(t,val('icone')));const x=document.createElement('div');x.className='txt';styleTxt(x,t.style);posiTxt(x,cur);x.textContent='Mon titre de page';b.appendChild(x)}
  else if(OBJ==='recherche'){const x=document.createElement('div');x.className='txt';x.style.transform='translateY(calc(-50% - '+(cur.monte/2)+'cqw))';x.style.textAlign='left';x.style.left=cur.x+'%';x.style.top='50%';x.style.width='auto';x.style.fontSize=cur.taille+'cqw';x.style.fontFamily='system-ui';x.style.fontWeight='400';x.style.color=COUL||'#fff';x.textContent='Recherche';b.appendChild(x)}
  else if(OBJ==='fleche'){b.style.display='flex';b.style.alignItems='center';b.style.gap='2%';b.style.width=Math.round(w*0.85)+'px';
   b.querySelector('img.fond')&&(b.querySelector('img.fond').style.flex='1');
   const f=t.image_fleche?document.createElement('img'):document.createElement('div');
   if(t.image_fleche){f.src=t.image_fleche}else{f.style.aspectRatio='1';f.style.background='#fc0'}
   f.style.width=cur.taille+'cqw';f.style.height='auto';f.style.flex='none';f.style.transform='translate('+cur.dx+'%, '+cur.dy+'%) scaleX(-1)';b.insertBefore(f,b.firstChild)}
  d.appendChild(b);a.appendChild(d)}
}
function reglages(){
 const r=$('#reglages');r.innerHTML='';
 for(const [k,titre,aide,lo,hi,pas,u] of ONGLETS[OBJ].champs){
  const c=document.createElement('div');c.className='reg';
  c.innerHTML='<b>'+titre+'</b><small>'+aide+'</small><div><input type="range" min="'+lo+'" max="'+hi+'" step="'+pas+'"><input type="number" step="'+pas+'"><span>'+u+'</span></div>';
  const [s,n]=c.querySelectorAll('input');s.value=n.value=cur[k];
  const m=v=>{cur[k]=parseFloat(v);s.value=n.value=cur[k];dessiner()};
  s.oninput=()=>m(s.value);n.oninput=()=>{if(n.value!=='')m(n.value)};
  r.appendChild(c)}
}
function onglets(){
 const o=$('#onglets');o.innerHTML='';
 for(const k in ONGLETS){const b=document.createElement('button');b.textContent=ONGLETS[k].nom;b.className=k===OBJ?'p':'';b.onclick=()=>{OBJ=k;choisir()};o.appendChild(b)}
}
function etat(){const o=themeCourant()[OBJ];$('#etat').textContent=ONGLETS[OBJ].nom+' : '+(o.regle?'réglé (enregistré)':'valeurs de départ (pas encore enregistrées)')+(themeCourant().image?'':' — image introuvable, aperçu approximatif')}
function choisir(){
 const t=themeCourant(),o=t[OBJ];cur={...o.valeurs};depart={...o.valeurs};
 $('#copie').style.display=OBJ==='icone'?'':'none';
 COUL=o.couleur||null;const cb=$('#couleurbox');cb.style.display=AVEC_COULEUR.includes(OBJ)?'':'none';
 $('#couleur-on').checked=!!o.couleur;$('#couleur').value=o.couleur||'#ffffff';
 onglets();etat();reglages();dessiner();msg('');
}
async function post(url,corps){
 const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(corps)});
 const j=await r.json();if(!j.ok)throw new Error(j.erreur);return j}
$('#save').onclick=async()=>{try{const j=await post('/api/enregistrer',{theme:$('#theme').value,objet:OBJ,valeurs:cur,couleur:AVEC_COULEUR.includes(OBJ)?COUL:undefined});themeCourant()[OBJ].couleur=COUL;themeCourant()[OBJ].valeurs={...cur};themeCourant()[OBJ].regle=true;
 for(const t of T)if(j.infos&&j.infos.includes(t.nom)){t[OBJ].regle=true}
 etat();msg('✅ Enregistré dans src/styles/'+$('#theme').value+'.scss'+(j.infos&&j.infos.length?' ('+j.infos.join(', ')+')':'')+' — rebuild pour le voir sur le téléphone.',true)}catch(e){msg('⚠️ '+e.message,false)}};
$('#tous').onclick=async()=>{if(!confirm('Appliquer ces valeurs ('+ONGLETS[OBJ].nom+') aux 10 thèmes ?'))return;try{const j=await post('/api/enregistrer-tous',{objet:OBJ,valeurs:cur,couleur:AVEC_COULEUR.includes(OBJ)?COUL:undefined});for(const t of T){t[OBJ].valeurs={...cur};t[OBJ].couleur=COUL;t[OBJ].regle=true}
 etat();msg('✅ Valeurs enregistrées dans les 10 thèmes'+(j.infos&&j.infos.length?' ('+j.infos[0]+')':'')+'.',true)}catch(e){msg('⚠️ '+e.message,false)}};
$('#couleur-on').onchange=$('#couleur').oninput=()=>{COUL=$('#couleur-on').checked?$('#couleur').value:null;dessiner()};
$('#depart').onclick=()=>{cur={...depart};reglages();dessiner()};
$('#copie').onclick=()=>{cur={...themeCourant().avatar.valeurs};reglages();dessiner();msg('Valeurs de l\'avatar reprises : pense à enregistrer.',true)};
fetch('/api/themes').then(r=>r.json()).then(j=>{T=j.themes;$('#polices').textContent=j.police_css||'';const s=$('#theme');
 for(const t of T){const o=document.createElement('option');o.value=o.textContent=t.nom;s.appendChild(o)}
 s.onchange=choisir;choisir();if(j.css.some(x=>x.startsWith('⚠️')))msg(j.css.join(' | '),false)});
</script></body></html>'''

CSS_MSGS=adapter_css()
for m in CSS_MSGS: print(m)
INIT=initialiser_icones()
if INIT: print('✅ Icônes initialisées avec les valeurs des avatars : '+', '.join(INIT))
port=8765
for p in range(8765,8776):
    try: srv=http.server.ThreadingHTTPServer(('127.0.0.1',p),H); port=p; break
    except OSError: continue
else: print('⚠️ aucun port libre entre 8765 et 8775'); sys.exit(1)
url='http://localhost:%d'%port
print('\nÉditeur ouvert sur',url,'(Ctrl+C pour arrêter)')
if not os.environ.get('NO_BROWSER'):
    try: subprocess.Popen(['xdg-open',url],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    except Exception: print('Ouvre cette adresse dans ton navigateur.')
try: srv.serve_forever()
except KeyboardInterrupt: print('\nArrêté.')
PY
