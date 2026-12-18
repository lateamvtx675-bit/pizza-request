# Pizza Request

Party game navigateur pour 1 à 6 personnes, avec des bots pour compléter la brigade à 3 places minimum. Mission : **Pizza Panic**. Les noms du jeu, de la mission et des rôles sont en anglais ; l’interface et les consignes sont en français. Aucune inscription, aucune IA externe, aucune commande ni transaction réelle.

À plusieurs, les rôles sont tirés au sort à chaque manche, hôte compris, avant la rotation à mi-parcours. En solo, Solo Chef conserve toutes les commandes.

## Jouer avec des bots

Dans le lobby, l’hôte clique sur **Compléter avec des bots** pour atteindre trois places, puis sur **Ajouter un bot** s’il en souhaite davantage (six places au maximum). Les bots sont toujours prêts ; le bouton × permet de les retirer avant la manche. Dans un lobby complet, l’arrivée d’un humain remplace une place de bot.

En solo, le joueur est **Solo Chef** et garde tous les boutons dès le départ : ingrédients, quantité, adresse, publicité et validation. Les bots transmettent leurs informations, préparent la commande et la valident automatiquement. Leur activité réelle est affichée dans **Le bon de la brigade**. Le bouton **Mettre les bots en pause** permet de préparer soi-même le panier ; le chrono continue. **Relancer les bots** réactive leur aide. Il n’y a pas de rotation en solo : aucune commande n’est retirée au joueur à mi-parcours. À plusieurs, les rôles restent répartis ; si un humain possède le bon, il clique sur **Transmettre mon bon aux bots** pour leur communiquer uniquement les informations de son rôle.

Chaque bot utilise les permissions de son rôle, effectue une action environ toutes les 1,4 seconde, corrige la promotion et ferme la publicité s’il en est responsable. Les bots ne commandent que lorsque le panier correspond au bon communiqué, après un bref délai de vérification. À plusieurs, la rotation les concerne aussi. Ils restent immobiles pendant les pauses et les déconnexions. L’hôte est toujours un humain. Aucune clé API ni service payant n’est nécessaire.

## Démarrer en local

Prérequis : Node.js 22 ou 24 LTS et npm.

```sh
npm ci
npm run dev
```

Ouvrir http://localhost:3000. Le même processus sert Vite et Socket.IO. Créer un salon, partager le lien ou compléter avec des bots, cliquer chacun sur « Je suis prêt ! », puis lancer avec l’hôte.

```sh
npm run build
npm start
```

Ces deux commandes servent la version de production sur le port 3000, ou sur le port fourni par `PORT`.

## Jouer avec des téléphones sur le même Wi-Fi

1. Démarrer le serveur sur l’ordinateur et garder ce dernier allumé.
2. Trouver son IPv4 locale avec `ipconfig` (par exemple `192.168.1.25`).
3. Sur l’ordinateur, ouvrir `http://192.168.1.25:3000` avant de créer le salon : le lien d’invitation utilisera ainsi une adresse accessible aux téléphones.
4. Sur chaque téléphone connecté au même réseau, ouvrir ce lien dans son propre navigateur. `localhost` désigne toujours l’appareil qui ouvre le lien.

Le serveur écoute sur `0.0.0.0`. Aucun réglage du pare-feu n’est modifié par le projet. Si Windows demande l’accès réseau, choisir soi-même ce qui convient à son réseau privé. Les réseaux invités avec isolation entre appareils peuvent empêcher la connexion. Sur HTTP local, le presse-papiers peut être indisponible : le lien reste affiché dans le lobby.

## Tout héberger sur Render — option retenue

Un seul **Web Service Node** sert le frontend compilé et Socket.IO. Pas de service statique séparé, pas de base de données, pas de variable Vite à configurer pour ce mode.

Mettre le contenu de ce dossier dans un dépôt Git accessible depuis votre compte Render, puis créer un Web Service depuis ce dépôt :

| Réglage           | Valeur                                                                               |
| ----------------- | ------------------------------------------------------------------------------------ |
| Runtime           | Node                                                                                 |
| Root Directory    | vide si `package.json` est à la racine ; sinon le chemin de ce dossier dans le dépôt |
| Build Command     | `npm ci && npm run build`                                                            |
| Start Command     | `npm start`                                                                          |
| Health Check Path | `/api/health`                                                                        |
| Environment       | `NODE_ENV=production`                                                                |

Un fichier `render.yaml` contient aussi cette configuration. Choisir le plan dans l’interface Render, en vérifiant les tarifs avant toute souscription. Le port `PORT` fourni par Render est lu automatiquement. Partager ensuite l’URL HTTPS du service, par exemple `https://votre-jeu.onrender.com`.

Références : [déploiement Express](https://render.com/docs/deploy-node-express-app), [WebSockets](https://render.com/docs/websocket), [limites du service gratuit](https://render.com/docs/free).

Le serveur et l’interface partagent la même origine. Socket.IO se connecte automatiquement au bon domaine. Les salons étant en mémoire, garder **une seule instance** du serveur. Un redémarrage, une mise en veille ou un déploiement efface les salons. Choisir un service qui reste actif si l’on veut une disponibilité continue.

### Option Netlify, si nécessaire plus tard

`netlify.toml` configure le frontend. Définir `VITE_SERVER_URL=https://votre-serveur.onrender.com` au moment de la compilation sur Netlify, et `CLIENT_ORIGIN=https://votre-site.netlify.app` côté serveur Render. Plusieurs origines peuvent être séparées par une virgule. Un frontend Netlify exige toujours le serveur Node séparé pour le multijoueur.

## Tests

```sh
npm test
npm run build
```

Les tests Node utilisent une horloge injectée pour vérifier les répartitions de rôles à 3–6, la confidentialité des vues, les autorisations, les limites du panier, les validations et leur anti double clic, la rotation, les perturbations, le chrono, la reconnexion, les départs, le transfert d’hôte et le nettoyage.

Pour le scénario navigateur, installer Google Chrome puis laisser `npm run dev` tourner dans un autre terminal :

```sh
npm run test:browser
```

Le scénario spécifique aux bots utilise la version de production : lancer `npm run build`, puis `PORT=3002 npm start` (PowerShell : `$env:PORT='3002'; npm start`) et, dans un autre terminal, `node tests/bots-browser.mjs`. Il vérifie une victoire solo au format téléphone, le retrait et l’ajout de bots, le rejeu, la rotation, la publicité et la validation humaine. `TEST_URL` permet de viser une autre URL, y compris le service Render.

Le script ouvre trois contextes Google Chrome indépendants, dont un en 390 × 844 avec interaction tactile simulée. Il utilise le vrai chrono de 90 secondes et dure environ quatre minutes. Les captures et le rapport sont dans `test-results/`. Il vérifie la création du salon, les rôles distincts et les secrets, les changements synchronisés, un refus d’action non autorisée, une commande incorrecte, la pénalité, la reconnexion Socket.IO et par actualisation, la rotation, la promotion, la publicité, une victoire, le contrôle du rejeu par l’hôte et une défaite à zéro.

## Règles et limites du MVP

- 10 secondes de lecture des rôles, puis compte à rebours 3–2–1. Le jeu dure 90 secondes.
- À 45 secondes restantes (les pénalités peuvent avancer ce moment), rotation des rôles et pause de lecture de 6 secondes. Le panier reste intact.
- Promotion après 18 secondes consommées : +1 pizza, avec un maximum de 4. La cible reste entre 1 et 3 : le responsable peut retirer la pizza ajoutée.
- Publicité après 60 secondes consommées, fermable uniquement par le responsable de validation. Deux perturbations au maximum.
- Mauvaise commande : −5 secondes. Un délai serveur de 1,5 seconde évite les validations répétées accidentelles.
- Déconnexion : pause immédiate. Même navigateur et même onglet (ou actualisation) récupèrent la place via un jeton stocké dans `sessionStorage`. Fermer définitivement l’onglet perd ce jeton. L’ouvrir dans un autre navigateur crée une autre session.
- Après 60 secondes d’absence, la place est retirée et une manche active se termine en échec pour éviter un rôle indispensable sans joueur. L’hôte est transféré à un joueur connecté. Un clic explicite sur « Quitter » a cet effet immédiatement.
- L’hôte relance vers le lobby ; tout le monde se remet prêt pour une nouvelle commande et des statistiques remises à zéro.
- Salons supprimés après 30 minutes sans activité. Aucun historique permanent.
- Les curseurs partagés apparaissent dans le faux site avec une souris ; ils sont masqués sur petit écran.
- Sons de synthèse originaux, bouton muet mémorisé. Pas de chat vocal intégré : parler en personne ou dans son outil habituel.
- Police Google Fonts facultative, avec polices système de secours. Illustrations originales en CSS, aucun asset de Windows ni de Gartic Phone.
- MVP entre amis : pas de modération publique, de protection anti-abus à grande échelle, de stockage Redis ni de montée en charge multi-instance.
