# Pizza Request

Party game coopératif en français : **2 à 6 participants**, bots compris. Un humain et un bot suffisent. Aucun compte pour jouer, aucune commande ni transaction réelle.

## Trois missions

- **Pizza Panic** : composer la garniture, choisir la quantité et l’adresse, puis commander.
- **Movie Night** : sélectionner exactement un film et les snacks demandés, le nombre de places et la salle, puis réserver.
- **Parcel Panic** : sélectionner l’objet, le carton et les protections demandées, la quantité et la destination, puis expédier.

L’hôte choisit la mission, le niveau et une série de **3 ou 5 manches** dans le lobby. L’option « Changer de mission à chaque manche » fait tourner les trois missions. Après chaque résultat, « Manche suivante » revient au lobby avec le score conservé. Après la dernière manche, « Nouvelle partie » remet le score à zéro.

Les rôles sont tirés au sort à chaque manche, hôte compris. À deux humains, chacun contrôle une partie du site et connaît des informations utiles à l’autre. À plusieurs, les rôles tournent à mi-chrono ; une pause de lecture de 6 secondes conserve le panier. Les informations privées restent filtrées par le serveur.

## Pression croissante

**Rush est le niveau par défaut.** Sur 3 manches : **60 → 50 → 40 secondes**, et **−8 → −9 → −10 secondes** par validation incorrecte. Sur 5 manches : 60, 55, 50, 45, 40 secondes. Les commandes se chargent davantage au fil des manches et les bots ralentissent légèrement.

**Chill**, pour s’entraîner : 90 → 80 → 70 secondes sur 3 manches ; 90, 85, 80, 75, 70 sur 5. Pénalité initiale de 5 secondes, puis une seconde supplémentaire par manche.

Chaque manche comporte au plus deux perturbations serveur : à 20 % du temps consommé, Cart Goblin sabote un champ du panier en Rush (la promotion modifie la quantité en Chill), puis une publicité aux deux tiers du chrono masque le site. Le responsable validation peut la fermer. Les pénalités peuvent avancer ces seuils et la rotation. Le panier reste réparable.

## Bots et jeu solo

« Compléter avec des bots » atteint le minimum de deux participants. L’hôte peut ajouter d’autres bots ou les retirer dans le lobby (six places au maximum). Ils sont toujours prêts. Dans un lobby complet, l’arrivée d’un humain remplace une place de bot.

En solo, **tous les boutons restent accessibles dès le départ**, sans rotation imposée :

- **Rush** : le joueur compose lui-même la sélection et clique sur Commander, Réserver ou Expédier. Les bots transmettent le bon et gèrent la quantité, la destination et la publicité. Ils ne peuvent plus gagner à sa place. Sans intervention humaine, la manche finit en défaite.
- **Chill** : aide complète ; les bots peuvent préparer et valider automatiquement.

Le panneau « Le bon de la brigade » affiche les informations communiquées et les actions réellement effectuées. « Mettre les bots en pause » suspend leur aide, le chrono continue ; « Relancer les bots » réactive l’aide. À plusieurs, le détenteur humain d’un bon clique sur « Transmettre mon bon aux bots » s’il veut leur communiquer ses informations. Un bot utilise seulement son propre bon et les informations transmises, avec les permissions de son rôle.

Les bots suivent un algorithme local au serveur : aucune clé API ni service payant. L’hôte est toujours un humain.

## Le faux virus et la gestion du salon

En Rush, **Cart Goblin** remplace la promotion. Une seule attaque par manche touche au hasard un article, la quantité ou la destination. Une bannière annonce exactement ce qui a changé et le champ reste souligné pendant dix secondes de jeu. Le bon attendu ne change jamais : les responsables peuvent réparer avec leurs boutons habituels. Le sabotage et son annonce sont synchronisés par le serveur. Il s’agit uniquement d’un événement fictif dans le jeu.

L’hôte dispose d’un bouton **Exclure** pour chaque autre humain dans le lobby et d’une croix dans les badges de la brigade pendant la manche. Une confirmation explique l’effet. La personne exclue retourne à l’accueil, son ancien jeton et ses permissions sont invalidés ; elle peut créer ou rejoindre un autre salon. En cours de manche, celle-ci se termine pour éviter un rôle orphelin. Les bots se retirent séparément dans le lobby.

## Le bureau vivant

Le bon demandé est affiché en grand dans le panneau latéral : quantité, articles séparés et destination. Il reste à côté du site pendant le défilement. Sur téléphone, le bouton fixe « Mon bon & mon rôle » ouvre un panneau ; le bouton « Fermer mon bon » revient au jeu. Les informations affichées viennent uniquement du bon privé du rôle et des informations déjà transmises à la brigade. Aucun corrigé ni indicateur de conformité n’est dévoilé en cours de jeu.

- **High Five** : après 10 secondes consommées, chaque participant doit cliquer dans une fenêtre de 5 secondes. Tout le monde ensemble rapporte **+5 secondes**, une seule fois par manche. Les bots répondent après la main d’un humain ; ils ne déclenchent jamais le bonus. Un essai raté ne retire pas de temps et impose 5 secondes avant une nouvelle tentative. Les pauses de déconnexion et de rotation suspendent aussi cette fenêtre. Les bots mis en pause ne participent pas.
- **Réactions rapides** : « C’est prêt ! », « Attendez ! », « Au secours ! » et « Oups… », affichées pendant 4 secondes avec le vrai pseudo. Délai de 1,8 seconde entre deux réactions d’une même personne. Aucun chat vocal ni texte libre.
- **Activité en direct** : le bureau indique l’auteur et l’article réellement ajouté ou retiré, les changements de quantité et de destination, et la fermeture de publicité.
- **Étoiles** : une victoire sans erreur avec au moins un tiers du chrono restant vaut 3 étoiles ; une autre victoire avec une erreur maximum vaut 2 étoiles ; les autres victoires valent 1 étoile. Une défaite n’en rapporte aucune. Le serveur calcule le résultat. Des confettis et des sons ponctuent les réussites ; les animations respectent le réglage de mouvements réduits.

## Musique et SFX

Musique de fond : **Pizza Request — Doodle Groove**, créée avec Suno et fournie en MP3 par le propriétaire du projet. Le fichier `src/doodle-groove.mp3` est inclus dans la compilation et servi par le même site : aucun compte Suno ni lecteur externe pour les joueurs. Lecture en boucle à volume doux après une interaction ; pause quand la musique est coupée ou l’onglet masqué, puis reprise à la même position.

Les effets de clic, panier, compte à rebours, rotation, virus, High Five, erreurs, promotions, pubs, victoire et défaite sont synthétisés avec Web Audio et restent indépendants de la musique.

Les boutons **♪** (SFX) et **♫** (musique) sont indépendants et mémorisés dans le navigateur. Le son démarre après un clic ou une touche, conformément à l’autoplay du navigateur. La musique se suspend dans un onglet masqué. Aucun changement du volume système. Le MP3 fourni remplace l’ancienne boucle synthétisée.

## Démarrer en local

Node.js 24 LTS recommandé (`.node-version` inclus).

```sh
npm ci
npm run dev
```

Ouvrir http://localhost:3000. Le même processus sert Vite et Socket.IO.

Version compilée :

```sh
npm run build
npm start
```

Le serveur écoute sur `0.0.0.0`, port 3000 ou la variable `PORT`.

## Téléphones sur le même Wi-Fi

Trouver l’IPv4 de l’ordinateur avec `ipconfig`, puis ouvrir par exemple `http://192.168.1.25:3000` sur l’ordinateur avant de créer le salon. Partager ce lien aux téléphones connectés au même réseau. `localhost` désigne toujours l’appareil qui ouvre le lien.

Aucun réglage du pare-feu n’est modifié par le projet. Si Windows demande l’accès réseau, choisir soi-même ce qui convient à son réseau privé. Les réseaux invités avec isolation entre appareils peuvent empêcher la connexion. Sur HTTP local, le presse-papiers peut être indisponible : le lien reste affiché dans le lobby.

## Hébergement Render

Site : https://pizza-request.onrender.com

Un seul **Web Service Node** sert le frontend compilé et Socket.IO. Paramètres :

| Réglage           | Valeur                                  |
| ----------------- | --------------------------------------- |
| Runtime           | Node                                    |
| Branch            | main                                    |
| Root Directory    | vide                                    |
| Build Command     | `npm ci --include=dev && npm run build` |
| Start Command     | `npm start`                             |
| Health Check Path | `/api/health`                           |
| Environment       | `NODE_ENV=production`                   |

Le `PORT` fourni par Render est lu automatiquement. Conserver **une seule instance**, les salons étant en mémoire. Un redémarrage, une veille ou un déploiement efface les salons. Le service gratuit peut mettre environ une minute à redémarrer après inactivité. Après une mise à jour, actualiser la page et recréer un salon.

Références : [Express](https://render.com/docs/deploy-node-express-app), [WebSockets](https://render.com/docs/websocket), [offre gratuite](https://render.com/docs/free).

Une configuration Netlify facultative est conservée : `VITE_SERVER_URL` doit pointer vers le serveur Node, et `CLIENT_ORIGIN` côté serveur vers le domaine Netlify. Plusieurs origines peuvent être séparées par une virgule. Un frontend Netlify exige toujours le serveur Node séparé.

## Vérifications

```sh
npm test
npm run build
```

Les tests serveur couvrent les rôles à 2–6, la confidentialité, les permissions, le tirage aléatoire, les bots, les trois missions, le minimum de deux participants, Rush perdable, les pénalités, les séries et scores, la difficulté croissante, les perturbations, la pause, la reconnexion, les départs et le nettoyage.

Laisser `npm run dev` ouvert pour le scénario à trois sessions Google Chrome indépendantes :

```sh
npm run test:browser
```

Pour tester la version compilée, lancer `npm run build`, puis un serveur sur le port 3002 (`PORT=3002 npm start`, ou PowerShell : `$env:PORT='3002'; npm start`). Dans un autre terminal :

```sh
node tests/bots-browser.mjs
node tests/missions-browser.mjs
node tests/party-browser.mjs
node tests/audio-browser.mjs
```

Le scénario audio vérifie le MP3 réellement servi (empreinte identique), son décodage, le signal audio, la boucle, les boutons muets séparés, la pause de visibilité et les préférences persistantes dans Chrome sur ordinateur et téléphone.

Le scénario party utilise trois sessions Chrome indépendantes (dont un téléphone) pour vérifier le bon latéral, les secrets, les réactions et le bonus synchronisés, la rotation, les étoiles et un humain avec un bot. Il vise le port 3000 par défaut ; définir TEST_URL pour le port 3002 ou Render.

Le premier vérifie le mode Chill. Le second joue une série Rush complète au format téléphone : Pizza gagnée manuellement après une erreur, Movie perdue sans action humaine, Parcel gagnée, score final réel de 2/3, réglage 5 manches et commandes audio indépendantes. Les préférences sonores, l’absence d’erreur JavaScript et de débordement horizontal sont aussi contrôlées. `TEST_URL` permet de viser une autre URL, y compris Render. Rapports et captures : `test-results/`.

## Limites du MVP

- État en mémoire, aucune base de données ni historique permanent ; une seule instance serveur.
- Déconnexion : pause de la manche pendant 60 secondes. Même navigateur et même onglet (ou actualisation) récupèrent la place et le rôle via `sessionStorage`. Fermer définitivement l’onglet perd ce jeton.
- Après 60 secondes d’absence, la place est retirée et une manche active se termine en échec pour éviter un rôle indispensable sans joueur. L’hôte est transféré à un autre humain. « Quitter » a cet effet immédiatement.
- Salons nettoyés après 30 minutes sans activité. Pas de modération publique ni de protection anti-abus à grande échelle.
- Curseurs des humains avec une souris dans le site partagé ; masqués sur petit écran.
- Pas de vocal intégré : parler en personne ou dans son outil habituel.
- Illustrations originales CSS/emoji ; polices Google Fonts facultatives avec polices système de secours. Identité propre à Pizza Request.
