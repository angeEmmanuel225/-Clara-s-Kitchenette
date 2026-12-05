
## Gagner plus : le réglage « Nombre de publicités »

Espace pro → Publicités → **Nombre de publicités** :
- **Discret** : 1 pub par page (réglage de départ).
- **Équilibré** : 2 à 3 pubs par page, 1 tous les 6 plats sur la carte (environ ×1,8 de gains).
- **Maximum** : jusqu'à 4 pubs par page, 1 tous les 4 plats et un petit bandeau en bas d'écran, que le client peut fermer (environ ×2,5).

Pour le bandeau en bas d'écran : coche « Bandeau en bas d'écran » pour un partenaire, ou crée un bloc AdSense « display » horizontal et colle son numéro dans la case « Bandeau ».

**Visites & gains estimés** : compteur sans cookie (pages vues par jour uniquement). Un appareil qui a ouvert l'espace pro n'est plus compté.

Après un changement de réglage, les visiteurs voient la nouvelle version en 2 minutes maximum.

## Espace publicités caché (séparé de l'espace pro)

Les publicités ne sont plus dans l'espace pro de Clara. Elles ont leur propre espace, avec leur propre mot de passe.

1. **Sur Render** → ton service → *Environment* → *Add Environment Variable* :
   - Key : `ADS_PASSCODE`
   - Value : ton mot de passe (long, différent de celui de l'espace pro)
   Sans cette variable, l'espace pubs reste fermé.
2. **Pour y entrer** : en bas de n'importe quelle page du site, appuie sur le petit **©** devant l'année (« © 2026 Clara's Kitchenette »), puis tape ton mot de passe.
3. Le mot de passe reste mémorisé tant que l'onglet est ouvert. Bouton « Se déconnecter » pour l'effacer tout de suite.
4. Après 5 mauvais mots de passe, l'accès est bloqué 15 minutes.

## Configurer Google AdSense (pas à pas)

Tout est aussi expliqué dans l'espace pubs, avec un bouton « Vérifier mon site ».

1. Crée ton compte sur adsense.google.com. Adresse du site : https://clara-s-kitchenette.onrender.com
2. Dans l'espace pubs, colle ton identifiant éditeur (pub-…). Laisse « Activer » décoché et clique sur Enregistrer.
   Le site publie alors tout seul `/ads.txt` et la balise `google-adsense-account` sur la page d'accueil.
3. Dans AdSense → Sites, choisis « Balise meta » (ou « Extrait ads.txt »). Clique sur Valider, puis sur Demander un examen.
4. Dans AdSense → Confidentialité et messages → Réglementations européennes, crée et publie le message de consentement (obligatoire en Europe).
5. Attends l'accord de Google.
6. Dans AdSense → Annonces → Par bloc d'annonces, crée des blocs « Annonces display » responsives. Colle leurs numéros (data-ad-slot) dans l'espace pubs.
7. Coche « Activer Google AdSense » et clique sur Enregistrer. Les annonces automatiques doivent rester désactivées.
