# kanade — règles de design

Référence des règles visuelles et d'interaction de kanade, layout pour Herdr.
Elle fixe le langage validé dans `prototypes/` ; l'implémentation native
(`layouts/`, `mods/kanade-*`) s'y conforme. Quand le natif oblige à un écart,
l'écart est écrit au §5, pas laissé dans le code.

Organisation du document : les **principes** d'abord, puis les **valeurs**
(repères de conception), les états, le clavier et le mouvement, les
**contraintes natives**, enfin les **questions ouvertes**, qui ne sont pas des
règles.

## 1. Principes

### Direction

- **Sobre et moderne, épuré mais pas vide.** Densité calme : peu de surfaces,
  peu de couleurs vives, beaucoup d'alignements. L'information reste présente
  à chaque ligne (icône, nom, détail ou trait) ; rien n'est décoratif.
- **Référence Notion / Supabase, sans copie.** Listes serrées, titres en
  retrait, détails en chiffres tabulaires, aucun cadre sur les zones : les
  marches de fond portent la structure, pas des bordures.
- **Un seul langage partout.** La même rangée, la même géométrie et les mêmes
  gestes servent la navigation, le travail, le contexte et les surfaces
  flottantes. Une zone nouvelle s'exprime avec les cinq éléments ci-dessous,
  pas avec un composant nouveau.
- **Hybride à égalité.** Agents, shells et programmes ont la même ligne, le
  même en-tête de volet et les détails utiles à chacun. Un espace
  sans dépôt, sans branche ni bookmark ou sans agent garde la même
  présentation ; les informations absentes ne laissent pas de vide.
- **Onglets verticaux.** Les onglets vivent sous leur espace dans la colonne
  de gauche, aux mêmes lignes que tout le reste — jamais en barre horizontale.
- **Couleur équilibrée, mouvement discret.** La couleur est réservée aux
  rôles, aux états et au texte terminal ; le reste est en trois encres
  tranquilles. Le mouvement explique un changement de place, il ne décore pas.

### Les cinq éléments

1. **Icône — identité, jamais état.** Le dessin dit *quoi* : programme,
   type de fichier, espace, section. Il est monochrome (`currentColor`, donc
   de l'encre de sa ligne), tracé fin, contenu dans une colonne de 16 px avec
   une taille optique propre aux logos remplis. L'état ne colore jamais
   l'icône : il a son élément propre, le trait. Exception unique : l'icône de
   l'élément courant (« ici ») passe à l'accent.
2. **Ligne — le conteneur universel.** Toute entrée est une ligne : icône à
   gauche, nom sur une ligne, au plus un détail aligné à droite. La cible de clic est la ligne entière ; le survol se lit sans
   déplacer quoi que ce soit. Les lignes ont une place calculée (haut,
   hauteur) et glissent quand elles changent.
3. **Trait — l'état et la mesure.** Deux orientations, un élément :
   - *vertical*, dans la gouttière avant l'icône : un état (voir §3) ;
   - *couché*, au pied de la ligne, du nom au bord droit : une mesure bornée
     par un seuil (voir §3).
   Chaque couleur du trait vertical est une couche en fondu : un changement
   d'état traverse les formes au lieu de sauter.
4. **Surface — la marche de fond.** Trois niveaux plats : `chrome` pour la
   navigation et le fond de fenêtre, `background`/`surface` pour le travail,
   `popover` pour le flottant (seul niveau avec une ombre portée). À
   l'intérieur, trois états sobres : survol, sélection, relevé (pressée /
   flottant). Aucun dégradé, aucune bordure de zone.
5. **Dépli — le détail sous sa ligne.** Le contenu secondaire s'ouvre dans le
   flux, sous la ligne parente, jamais en sautant par-dessus : lignes enfants
   un niveau plus loin, bloc de code, note en texte enveloppé, bandeau
   d'activité. La ligne parente annonce le dépli par un chevron qui remplace
   l'icône au survol ou au focus — l'icône propre ne bouge jamais.

Application aux zones (mêmes éléments, mêmes gestes) :

| Zone | Icône | Ligne | Trait | Surface | Dépli |
|---|---|---|---|---|---|
| Colonne gauche (espaces, onglets, pied) | espace, programme ou ressource | titre d'espace, onglet, sous-agent, quota, machine | état agrégé le plus urgent, plié ou masqué compris | `chrome`, sélection sur l'espace/onglet courant | onglets, sous-agents, bandeau de l'heure, détail quota/machine |
| Zone de travail (terminaux) | programme en tête de panneau | en-tête de panneau (36 px) | état du terminal, jauge de contexte au pied de l'en-tête | `background`, coin arrondi 10 px sur `chrome` | menu du panneau (flottant) |
| Colonne droite (un ou deux mods) | mod, type de fichier, ressource | titre du mod, branche ou bookmark, fichier, note, session | ajouté/modifié, en retard, coché ; état d'un mod caché sur son icône ; jauge d'étapes | `chrome` | diff, note et étapes, texte de session |
| Flottants (menus, « Aller à », réglages, carte machine, terminal rapide, notification) | même jeu d'icônes | mêmes lignes, même liste | mêmes états, sélection en `raised` | `popover` + ombre, voile derrière les modaux | sections de menu, aperçu au clavier |

### Agencement

- Trois zones en rangée : navigation à gauche, travail au centre, contexte à
  droite. Le centre est une feuille (`surface`) posée sur le fond `chrome`
  avec une marge régulière ; les panneaux terminaux se partagent l'espace
  avec une gouttière constante et des coins arrondis.
- La colonne de gauche se replie en rail d'icônes : les lignes gardent leur
  icône et leur trait, seuls nom, détail et jauges disparaissent (sans
  glissement horizontal des icônes), et le nom complet reste disponible en
  infobulle.
- La colonne de droite montre **un ou deux mods** : un titre par page et une
  bande d'icônes commune (voir « Colonne de droite »). Elle se ferme
  entièrement ; la zone de travail reprend la
  place et les boutons de fenêtre viennent se loger au-dessus du panneau
  du haut à droite, l'en-tête de ce panneau laissant la place libre.
- Les flottants naissent au point d'action (menu sous son bouton, « Aller à »
  centré en haut), restent dans la fenêtre avec une marge minimale, et
  rendent le focus à leur déclencheur à la fermeture.

### Visibilité conditionnelle et stabilité du pointeur

- **La cible sous le pointeur ne bouge jamais.** Pendant que le pointeur est
  dans la colonne de gauche, aucune ligne n'apparaît ni ne disparaît au-dessus
  de lui : un changement arrivé ailleurs ne réordonne pas ce qu'il vise.
  L'état nouveau se reporte sur la ligne de l'espace parent (trait agrégé) et
  la liste se met à jour quand le pointeur sort.
- Une ligne qui arrive naît fermée, au pied de la précédente, puis s'ouvre ;
  une ligne qui part se referme de la même façon. L'ordre de tabulation suit
  l'ordre visuel.
- Dans la colonne de gauche, un espace fermé ne montre que ses onglets
  porteurs d'un état ou l'onglet courant ; l'espace courant montre tous ses
  onglets par défaut. L'état masqué n'est jamais perdu : il remonte en trait
  sur la ligne de l'espace.
- Le chevron de dépli n'existe qu'au survol ou au focus visible de la ligne ;
  sa zone de clic est réservée en permanence pour ne rien déplacer.
- Un détail vide n'occupe aucun espace. En tête de panneau étroite, le
  détail passe en infobulle plutôt que de tronquer le nom.
- L'onglet courant reste en vue : atteint au clavier, ou quand le pied
  grandit, la liste défile jusqu'à lui — jamais pendant que le pointeur est
  dans la colonne.

### Actions d'une ligne

- **Trois actions au plus**, à droite, à la place du détail : elles
  apparaissent en fondu au survol, immédiatement au focus, et leur place est
  réservée en permanence pour que rien ne bouge ni ne se retronque.
- Les mêmes actions sont toujours dans le menu contextuel (clic droit, touche
  Menu, `Maj`+`F10`). Le survol est un raccourci, jamais le seul accès.
- **Une action destructive a une annulation, sinon un second appui** (4 s).
  Elle n'est pas la première sous le pointeur, sauf si elle est seule et
  annulable. Aucune boîte de confirmation.
- **L'édition se fait dans la ligne** et survit à tout nouveau rendu : ni le
  texte, ni le curseur, ni le focus ne se perdent.
- **Glisser** relève la ligne sous le pointeur, les autres font place. Le
  geste est toujours doublé par `Alt`+`↑`/`↓`.

### Sous-agents

- Un sous-agent qui porte un état est visible sous l'onglet de son parent, un
  niveau plus loin, sans clic : trois lignes au plus, puis « n more ». Au
  repos, il n'apparaît qu'au dépli.
- **Chevron ouvert, une seule heure.** Pour un onglet porteur d'un agent, dès
  que son chevron est ouvert — dépli automatique parce que des sous-agents
  portent un état, ou dépli à la main avant même le premier sous-agent — une
  seule ligne « dernière heure » du parent précède ses sous-agents, jamais une
  par sous-agent. Chevron fermé : ni l'heure ni les sous-agents, seul le
  compteur « +n ». Sans agent en tête d'onglet : jamais d'heure. Sous le
  pointeur, ni l'une ni les autres n'apparaissent ni ne disparaissent, sauf le
  geste explicite sur cet onglet.
- Replié, la ligne parente dit combien elle en masque (« +2 ») et porte leur
  état le plus urgent, jusqu'à l'espace, la machine et le rail — sans doubler
  un état déjà visible juste dessous.
- Un sous-agent bloqué se répond depuis son terminal flottant.
- **Avec ou sans terminal, un sous-agent est une ligne.** Celui qui tourne dans
  le processus de son parent suit les mêmes règles ; il s'ouvre en lecture
  seule, et ses actions se limitent à ce qui est possible.

### Colonne de droite

- **Une page par défaut**, deux au plus. En haut le titre du mod, dessous (ou au
  pied, au choix) une bande avec une icône par mod, puis la page. La plaque de
  sélection glisse d'une icône à l'autre ; la page arrive du côté de son icône.
- **La page garde son état** quand on la quitte : défilement, déplis, saisie.
  Le mod affiché est retenu par espace.
- **Un mod caché parle par son icône** : le trait habituel, avec sa forme,
  jamais une icône colorée ni une pastille. L'afficher l'efface.
- **Deux mods** : une moitié haute et une basse, 140 px au moins chacune,
  séparation déplaçable. Dans la bande, celui du bas porte une demi-plaque.
- **Un mod externe dessine toute sa page.** Le cadre ne fournit que le nom,
  l'icône, les couleurs de rôle, le démarrage et l'échec ; un échec reste dans
  sa page et n'atteint pas les autres.
- **Files** ouvre sur la branche ou le bookmark et le total des changements
  du dossier affiché. Sans dépôt, l'arbre reste, sans cette ligne de tête.
  Un dossier replié porte le total de ce qu'il masque.
- **Notes** : celles de l'espace, puis « Everywhere », sur la même page. Une
  note cochée reste à sa place jusqu'au lendemain, puis rejoint « Done ». Une
  note non cochée n'est jamais supprimée d'elle-même.

### Réglages

- **La fenêtre des réglages n'est pas modale** : chaque choix s'applique
  aussitôt au layout visible derrière, qui est le seul aperçu.
- Deux à quatre valeurs courtes : contrôle segmenté dont la plaque glisse. Un
  oui/non : une ligne avec « On » / « Off ». Au-delà : un dépli dont la valeur
  courante porte le trait « choix courant ».
- Une option rendue inutile par une autre est grisée, dit pourquoi et garde sa
  valeur. Chaque option, et chaque section, revient à son défaut.
- Dans les réglages, l'état reste lisible au survol : les actions se placent à
  côté, pas à sa place.
- **« Off » éteint** : un mod coupé quitte le layout et s'arrête, il n'est pas
  seulement caché. Ses données restent.
- Réordonner ne change jamais ce qui est affiché.

### Mesures et shells

- **Une mesure absente n'est pas affichée.** Une lecture en échec garde ses
  derniers chiffres, grisés, avec leur âge et la raison ; après 3 minutes, plus
  de chiffre.
- Les mesures sont celles de la machine de l'espace courant.
- **Un shell masqué ne se signale que si un programme y tourne** : une ligne
  sous son onglet. Le terminal rapide laisse `Échap` au shell ; son raccourci
  et son bouton restent donc affichés.

## 2. Valeurs

### Métriques

| Mesure | Valeur |
|---|---|
| Ligne | 30 px de haut ; sélection inset 12 px, rayon 6 px |
| Densité compacte | ligne 26 px, texte déplié 18 px, en-tête de panneau 32 px, interface 12,5 px, détail 11,5 px ; le texte des terminaux ne change pas ; aucune cible sous 24 px |
| Colonnes | gauche 272 px (repliée : 56 px, 84 px sur macOS pour les boutons système), droite 320 px ; à partir de 2000 px de large : 304 px / 368 px |
| Gouttière d'une ligne | trait à 4 px (12 px dans l’arborescence de Files), icône à 20 px (16 px), nom à 46 px, détail terminé à 20 px du bord droit (largeur max 62 %) |
| Indentation | 26 px par niveau, trois niveaux au plus ; l'icône d'un enfant se place sous le nom du parent |
| Zone de travail | marge 8 px sur `chrome` ; panneaux rayon 10 px, gouttière 8 px ; en-tête 36 px, terminal à partir de 44 px |
| Bande d'icônes | un pas de 36 px par mod ; au-delà de la largeur, un bouton « … » |
| Haut de colonne gauche | 44 px ; ligne « Aller à » fixe entre le haut et la liste défilante ; pied fixe en bas, 42 % de la hauteur au plus, puis il défile |
| Rayons | lignes et outils 6 px, feuilles et flottants 10 px, trait 2 px, jauge 1 px |
| Espacements | sections de la colonne droite séparées par 10 px (6 px après le titre) ; groupes 6 px ; outil dépassant un bloc 8 px |
| Flottants | menu et calendrier 288 px, carte machine 340 px, réglages 520 px, « Aller à » 560 px max, notification 340 px, terminal rapide 70 % × 70 % (60, 70 ou 75) ; marge au bord de fenêtre 8 px |

Typographie :

- Interface : Geist (repli `system-ui`), 13 px / 20 px. Détail : 12 px, encre
  `dim`, chiffres tabulaires.
- Terminal et code : JetBrains Mono (repli `ui-monospace`), 13 px / 20 px ;
  code déplié 12 px / 20 px. Le texte déplié suit une grille de 20 px en
  densité normale, de 18 px en compacte.
- **Les deux polices se choisissent** dans les réglages, chacune à part :
  interface et terminal. Aucune mesure ne suppose donc Geist : un texte trop
  long se tronque, il ne pousse ni ne recouvre rien.
- Trois encres pour le texte : nom courant en `foreground`, repos en
  `muted`, détail et secondaire en `dim`. Un titre de section ou de panneau
  est en `foreground` graissé (550), jamais en plus grand.
- Temps relatifs en minutes, jamais en secondes (`now`, `min`, `h`, `j`).

### Couleurs et rôles

Les composants ne parlent que par rôles — jamais par nom de palette. Deux
thèmes, tous deux sombres, remplissent les mêmes rôles : **Catppuccin Mocha**
(par défaut) et **Dark**, neutre et sans teinte. Dans les deux, l'accent est
bleu et distinct de `working` : « ici » ne se confond jamais avec « au
travail ». Une variante **Glass** viendra après la première version ; rien ne
doit la supposer absente (pas de couleur en dur, pas de surface empilée pour
imiter une couleur).

`tint` et `popover_hover` sont propres à kanade. Les deux thèmes les donnent ;
s'ils manquent, la bibliothèque les déduit des autres rôles.

| Rôle | Usage | Mocha | Dark |
|---|---|---|---|
| `chrome` | fond de fenêtre, colonnes de navigation | `#11111b` | `#0d0d10` |
| `canvas` | fond de fenêtre hors feuilles | `#11111b` | `#0d0d10` |
| `background` | fond terminal | `#1e1e2e` | `#19191d` |
| `surface` | feuille de travail | `#1e1e2e` | `#19191d` |
| `popover` | flottants | `#2b2c3f` | `#27272c` |
| `hover` | survol (navigation) | `#1a1a27` | `#17171b` |
| `popover_hover` | survol (flottant) | `#323348` | `#303036` |
| `selected` | ligne courante (navigation) | `#26273a` | `#232329` |
| `raised` | ligne courante (flottant), bascule enfoncée | `#3a3b52` | `#37373e` |
| `border` | piste de jauge, segments creux | `#34364a` | `#313138` |
| `input` | curseur creux, segment au repos | `#6c7086` | `#6e6e78` |
| `foreground` | texte courant | `#cdd6f4` | `#e8e8ec` |
| `muted` | texte au repos, valeur de jauge | `#a6adc8` | `#b0b0ba` |
| `dim` | détail, secondaire | `#8f95b0` | `#9797a2` |
| `accent` | focus, « ici », choix courant | `#89b4fa` | `#8fb3f0` |
| `cursor` | curseur terminal | `#f5e0dc` | `#e8e8ec` |
| `selection` | sélection de texte | `#45475a` | `#3d3d45` |
| `working` | état en cours, dépassement | `#f9e2af` | `#e3bd6e` |
| `blocked` | attend l'utilisateur | `#f38ba8` | `#f0776c` |
| `done` | terminé, ajouté | `#a6e3a1` | `#82cf9b` |
| `tint` | fond de la ligne bloquée | `#2c1c2a` | `#2a1718` |
| `ansi1` … `ansi6` | texte terminal uniquement | `#f38ba8` `#a6e3a1` `#f9e2af` `#89b4fa` `#f5c2e7` `#94e2d5` | `#f0776c` `#82cf9b` `#e3bd6e` `#8fb3f0` `#c9a0dc` `#7cc4c4` |

`dim` passe sous 4,5:1 sur `raised`, et sur `popover_hover` en Mocha : sur ces
deux fonds, le détail est en `muted`.

Le survol ne s'applique pas là où la ligne est déjà la surface courante
(panneau au premier plan, feuille de travail) : un fond par fonction, jamais
deux.

### Icônes

- Tracé Lucide, trait 1,75, extrémités rondes, encre courante ; logos de
  programmes remplis, ramenés à une même masse optique dans la colonne de
  16 px (tailles réelles 12,5 px à 16 px selon le dessin).
- Espace : un dessin expressif de la série fixe (maison, lampe, carte,
  flamme…), choisi une fois et gardé ; le choix se fait dans une grille
  dépliée sous la ligne de l'espace.
- Fichier : par type et extension (atome, accolades, base, livre, paquet,
  image), un dessin dédié pour les fichiers de test.
- État ou repli : dossier fermé/ouvert, chevron droite/bas — toujours
  monochrome, jamais coloré.

## 3. États, traits, jauges et seuils

Chaque état se lit **sans la couleur** : longueur, largeur, fondu ou texte
barré suffisent. La couleur ne fait que confirmer.

| État | Trait vertical | Autres signes |
|---|---|---|
| Repos | absent | nom en `muted` |
| Au travail | 10 px de haut, respiration lente (opacité 1 → 0,38 en 2,8 s par sens) | — |
| Vous attend (bloqué) | 28 px de haut, 5 px de large | fond de ligne en `tint`, nom et icône en `foreground` |
| Terminé / ajouté / coché | 22 px de haut | — |
| En retard | 22 px de haut, jamais le fond `tint` ni la largeur du bloqué | détail daté (« hier », « aujourd'hui ») |
| Choix courant (« ici ») | 22 px de haut, en `accent` | icône en `accent` |
| Supprimé / fait | selon l'état porté, ou absent | nom barré (trait 1 px), en `dim` |
| Mod affiché en bas | celui du mod | demi-plaque au pied de son icône, dans la bande |
| Volet en retrait | trait propre au terminal, atténué | voile `surface` à 0,12 sur le terminal, curseur creux (contour `input`) ; au-delà, l'encre `dim` passerait sous le contraste lisible |
| Ligne courante | trait propre | fond `selected` (navigation) ou `raised` (flottant), nom et icône en `foreground`, détail remonté d'un cran d'encre |

En densité compacte, les traits de 22 et 28 px passent à 18 et 24 px ;
les largeurs et le trait court de 10 px ne changent pas.

Le trait vertical est réservé à cette liste d'états. Un fichier modifié porte la forme « au
travail », une échéance du jour la même, une échéance dont l'heure est passée la forme « en retard », un fichier ajouté la forme
« terminé ». Ce sont des réemplois de formes, pas des états visuels autonomes.

**Agrégation.** Une ligne parent (espace, onglet, machine) porte l'état le
plus urgent de ce qu'elle masque, dans l'ordre : bloqué, puis terminé, puis
au travail.

**Jauge couchée.** Piste `border` de 2 px ; valeur en `muted` ; le seuil est
une encoche de 4 px de large creusée dans la barre, teintée de la surface qui
la porte ; au-delà du seuil, une seconde couche `working` apparaît par fondu.
Le détail écrit toujours le sens de la mesure (« % restant », « % utilisé »,
« libre »). Chaque mesure a son propre seuil :

| Mesure | Seuil | Sens |
|---|---|---|
| Contexte d'un agent (en-tête de panneau) | 80 % | utilisé |
| Quotas de fournisseur (fenêtre 5 h / hebdomadaire) | 10 % restant | restant |
| Machine : processeur, mémoire | 15 % libre | libre |
| Machine : disque | 10 % libre | libre |
| Étapes d'une tâche | aucun | progression seule |

**Bandeau d'activité** (dépli d'un onglet d'agent, automatique ou à la main ; fermé, aucun bandeau) : dernière heure en segments
proportionnels aux minutes — creux 2 px (`border`), repos 2 px (`input`),
travail 5 px, terminé 9 px, bloqué 12 px. La hauteur porte l'état autant que
la couleur.

**Diff déplié.** Ajout : filet vertical `done` de 3 px sur la hauteur du texte
(20 px ou 18 px) en gouttière, texte en `foreground`.
Retrait : filet `blocked` de 3 × 8 px, texte `dim`
barré.

## 4. Clavier, focus et mouvement

- **Flèches haut/bas** : d'une ligne à l'autre dans toute liste (colonnes,
  flottant, feuille). **Flèche droite** ouvre le dépli, **flèche gauche** le
  referme, sans quitter la ligne. Le bouton chevron hors tabulation : le
  clavier passe par la ligne.
- **Focus visible** : contour `accent` 2 px, rentrant (décalage −2 px), sur
  les lignes et outils ; jamais sur le champ de saisie ni le terminal, où le
  curseur fait foi. Lien d'évitement « Aller aux terminaux » en premier ;
  zone lecteur d'écran annonce « nom, état » à chaque changement d'état
  d'agent ; ligne courante en `aria-current`, dépli en `aria-expanded`,
  étapes cochables en cases à cocher réelles.
- **Raccourcis** (proposés ; ceux de Herdr et de la personne priment) :
  `Ctrl`/`⌘`+`Maj`+`K` Aller à, `Alt`+`↓` agent
  suivant, `Alt`+`Maj`+`S` réglages, `` Ctrl ``+`` ` `` terminal rapide,
  `Ctrl`/`⌘`+`Maj`+`T`/`O`/`E`/`Z`/`X` nouveau, fendre droite/bas, plein
  écran, fermer ; `Ctrl`/`⌘`+`Maj`+`B` colonne gauche, `Alt`+`Maj`+`B` colonne droite ; `Alt`+`1`–`9` espaces.
  Dans un terminal bloqué : `1`–`3`, `↑`/`↓`, `Entrée`, ou clic sur le choix.
- **Dans une liste de notes** : `N` nouvelle, `Espace` coche, `F2` titre, `E`
  texte, `D` échéance, `Suppr` supprime, `Alt`+`↑`/`↓` déplace.
- **Flottants** : piège de tabulation, `Échap` ferme et rend le focus,
  survol et focus synchronisent la ligne courante. Deux exceptions : le
  terminal rapide, où `Échap` va au shell, et les réglages, qui ne piègent pas
  le focus puisqu'ils ne sont pas modaux.
- **Rappels** : une échéance avec heure prévient une seule fois à l'heure
  dite ; plusieurs rappels manqués tiennent en une seule notification. Une date
  sans heure ne prévient jamais.
- **Mouvement** : glissement 200 ms, fondu simple 150 ms, easing
  `cubic-bezier(.33, 0, .2, 1)` ; trait 240 ms, remplissage de jauge 600 ms.
  Seules `opacity`, `width`, `height`, `left` et `top` bougent. Le réglage
  « Motion » de l'application et `prefers-reduced-motion` coupent toute
  transition et toute animation, respiration comprise.

## 5. Contraintes liées à Herdr

### Cadre et réglages

- **Disposition.** Sans barre de titre, les hauts des deux colonnes servent à
  déplacer la fenêtre. Si les deux colonnes disparaissent, il ne reste plus
  de zone de déplacement. Largeurs initiales : 272 px à gauche (56–400 px),
  320 px à droite (280–480 px) ; voir §2 pour le rail et les grands écrans.
- **Boutons de fenêtre.** Sur macOS, réserver le coin supérieur gauche aux
  boutons système. Sur Linux et Windows, si `window().buttons` est vrai,
  dessiner les boutons en haut à droite. Colonne droite fermée, les placer
  sur le volet du haut à droite, ou sur le premier volet si Herdr ne permet
  pas de retrouver la disposition.
- **En-tête étroit.** Sous 300 px utiles, le dossier passe en infobulle.
  Près des boutons de fenêtre, garder le nom entier ou au moins 40 px de
  nom ; sinon, l'icône seule. Si elle ne tient pas non plus, ne rien mettre
  sous les boutons. Nom et dossier restent dans l'infobulle.
- **Terminaux.** Herdr peint le terminal sur `background` ; le voile de
  0,12 couvre le corps du volet en retrait. À 0 px de gouttière, remplacer
  les coins arrondis par une bordure de 1 px pour séparer les volets.
  Herdr impose aux terminaux flottants et au menu de clic droit du terminal
  une bordure de 1 px et un rayon de 8 px ; une notification occupe 340 × 72 px.
- **Modularité.** Herdr ne charge un mod que depuis son dossier : chaque
  `kanade-*` y reçoit les fichiers communs dont il a besoin. Les options
  natives (oui/non ou 2 à 6 valeurs) ne changent pas la structure.
  `kanade-core` recompose le layout pour retirer les mods coupés, répartir
  les pages et appliquer le thème et les polices. Les couleurs viennent
  des rôles du §2, jamais d'une palette propre au composant.
- **Polices.** Dans « Look », choisir séparément l'interface et le terminal :
  défaut de kanade, « Same as Herdr » ou famille installée. Une famille
  disparue garde son choix mais revient visiblement au défaut. L'API ne
  garantit pas les chiffres tabulaires ; mesurer avec la police en usage.
- **Mises à jour.** Une notification par version, pas d'installation sans
  geste hors mode automatique. Proposer l'annulation de la dernière mise à
  jour. Pour une copie de travail jj, indiquer les commandes à lancer
  soi-même, ne pas piloter Git à sa place.

### Lignes, focus et mouvement

- **Cibles contiguës.** Le fond de ligne laisse 1 px en haut et en bas,
  la zone cliquable prend toute la hauteur. Garder l'identité de la cible
  entre appui et relâchement, même quand « Motion » est coupé.
- **Colonne gauche.** Tant que le pointeur y reste, figer l'ordre et les
  places dans toute la liste et son pied, sauf geste explicite. Une ligne
  disparue garde sa place, marquée « gone ». Actualiser les traits des
  parents sans attendre la sortie du pointeur. Dans le rail, ne garder du
  pied que les lignes de premier niveau ; un trait court signale un seuil
  de machine ou de quota franchi, même sans jauge.
- **Sous-agents dès la première version.** Dans les trois lignes visibles
  d'office, les bloqués passent en premier. Au-delà, « n more » porte
  l'état le plus urgent du reste. Dans un arbre, plafonner le retrait à
  trois niveaux. Avec terminal, ouvrir le terminal flottant ; sans terminal,
  ouvrir la conversation en lecture seule si elle est identifiée sans
  ambiguïté. Ne proposer l'arrêt que s'il est possible, sur second appui.
  Les agents internes à Pi et ses workflows dépendent des données de
  l'extension Pi de kumi ; kanade ne l'installe pas.
- **Déplis accessibles.** Herdr ne fournit ni `aria-expanded` ni
  `aria-current` pour ces lignes. Le libellé accessible dit « folded » ou
  « unfolded » et « current » ; `aria_selected` marque la sélection.
  Les cases utilisent le rôle `check_box` et disent leur état.
- **Raccourcis.** `Ctrl`+`,` et `Ctrl`+`Maj`+`F` restent à Herdr.
  Les réglages de kanade sont sur `Alt`+`Maj`+`S`, la colonne droite sur
  `Alt`+`Maj`+`B`, l'annulation sur `Alt`+`Maj`+`Z`. Les raccourcis de
  `keys.json` ne s'appliquent qu'à ce layout. Fermer un onglet ou un espace
  dans kanade demande un second appui : Herdr ne restitue pas ses divisions.
- **Animation.** Herdr anime seulement `opacity`, `width`, `height`, `left`
  et `top`. À défaut de la courbe exacte, utiliser `ease-out`. Seuls les
  traits visibles respirent, car la boucle redessine le mod entier. Le
  réglage « Motion » coupe aussi cette boucle. La préférence système de
  mouvement réduit dépend du moteur ; le mod ne peut pas la lire directement.
- **Survol.** Informations, chevrons et boutons reprennent le fondu de
  Quotas : sortie de 220 ms, entrée de 220 ms après 120 ms, dans les deux
  sens. Un seul rendu par entrée ou sortie réelle, jamais par mouvement.
  Sans branche affichée, le badge au repos est à droite. Au survol, il
  glisse en 200 ms à gauche de + et … ; il attend la fin du fondu de sortie
  des boutons (220 ms) avant de revenir en 200 ms. Les cibles restent fixes.
  Au clavier ou sans « Motion », le changement est immédiat. Pendant un
  renommage, les autres lignes gardent leurs actions sans se déplier.
- **Colonnes.** Les ouvrir ou les replier sans animation évite de
  redimensionner chaque terminal à chaque image.

### Pages de droite

- **Une bande, pas d'accordéon.** Sans mod, proposer « Choose mods » dans
  l'en-tête. Bande en bas, ouvrir ses menus vers le haut. S'il ne reste pas
  140 px par moitié, masquer celle du bas sans perdre son choix ; la faire
  revenir dès que la hauteur le permet.
- **Transition `axis`.** Herdr ne dessine qu'une page par pile. La plaque
  réagit dès le clic ; la page sortante s'efface en reculant de 24 px
  (60 ms, `ease-in`), la suivante entre du côté de son icône sur 40 px
  (160 ms, `ease-out`). Une page externe n'est animée ni au départ ni à
  l'arrivée. En cas de clics rapprochés, le dernier choix l'emporte.
- **Dossier de Files.** Partir du dossier de l'espace. Suivre le dépôt du
  volet actif s'il est imbriqué ou si le volet travaille ailleurs. Entre
  dépôts imbriqués, le plus proche l'emporte ; à racine égale, jj prime sur
  Git. Montrer le bookmark le plus proche de `@`, à défaut `@` et le début
  de l'identifiant de changement. Un bookmark n'est pas une branche extraite.
- **Arbre réel.** Réunir sur une ligne les dossiers en chaîne unique ; au-delà
  de trois retraits, écrire le chemin dans le nom. Au premier affichage,
  déplier les dossiers modifiés jusqu'à 12 fichiers changés. Ne pas compter
  les fichiers sans changement : cela imposerait de parcourir tout le dépôt.
  Ouvrir un fichier dans l'éditeur choisi, sinon dans son application locale.
- **Grandes listes.** Annoncer les limites de lecture et d'affichage plutôt
  que de faire passer une liste partielle pour complète. Au-delà de 80 lignes,
  la liste commune ne dessine que le voisinage de la partie visible.

| Dans Files | Limite |
| --- | --- |
| Fichiers changés pris en compte | 20 000, puis « 20000+ » |
| Entrées par dossier | 200, puis 400 de plus par clic |
| Lignes de la page | 800 |
| Fichiers dans « Only changes » | 500 |
| Fichiers dans « Show all diffs » | 60 |
| Lignes dépliées par fichier | 80, puis 1 000 |

**Limites connues, pas des dérogations au §7.** Un nouveau rendu doit
préserver la saisie. Dans Notes, quitter la page ou l'espace en cours de
saisie enregistre le texte mais ferme le champ. Après le menu de clic droit
d'un terminal flottant, `Échap` ferme le menu mais il faut recliquer dans
le terminal pour lui rendre le clavier. La fenêtre des réglages peut
dépasser pendant son déplacement ; sa position est bornée à la réouverture.
À zoom 1, Herdr ne réserve que 6 px pour saisir la séparation de 2 px
entre les deux pages, en deçà de la cible minimale de 24 px.

## 6. Questions ouvertes

- **Glass.** Quelles surfaces deviennent translucides, et comment garder les
  marches de fond lisibles quand le bureau passe derrière ?

## 7. Checklist de vérification

- [ ] Chaque nouvelle entrée reprend les éléments utiles, sans décoration.
- [ ] Icône monochrome d'identité ; l'état n'est porté que par le trait, la
      jauge ou le texte — jamais par la couleur de l'icône (hors « ici »).
- [ ] Contraste du texte d’au moins 4,5:1 dans les deux thèmes, volets en retrait compris.
- [ ] Chaque état se reconnaît en niveaux de gris (longueur, largeur,
      fondu, barré, voile) avant de se reconnaître en couleur.
- [ ] Même ligne, même géométrie dans les colonnes, la zone de travail et
      les flottants ; indentation par pas de 26 px, hauteurs multiples de
      20 px pour le texte déplié.
- [ ] Aucune cible ne bouge sous le pointeur ; un état hors champ remonte en
      trait sur son parent au lieu de réordonner la liste.
- [ ] Dépli joignable au clavier (flèches), annoncé (`aria-expanded`), et
      chevron visible au focus comme au survol.
- [ ] Couleurs uniquement par rôles ; les deux palettes produisent le même
      dessin aux mêmes places.
- [ ] Jauge : sens écrit dans le détail, seuil en encoche, dépassement en
      seconde couche — pas de changement de couleur de la valeur.
- [ ] Chaque action de survol existe aussi au clavier et dans le menu contextuel.
- [ ] Toute action destructive s'annule ou demande un second appui.
- [ ] Une saisie en cours survit à un nouveau rendu.
- [ ] Vérifié en densité normale et compacte, aucune cible sous 24 px.
- [ ] Glissement de 200 ms, fondu croisé de 340 ms, retour du badge en
      420 ms (attente comprise), remplissage de 600 ms ; le réglage Motion
      et `prefers-reduced-motion` coupent le mouvement.
- [ ] Rien n'est animé hors `opacity`, `width`, `height`, `left`, `top` ;
      les deux thèmes gardent le même agencement au pixel près.
