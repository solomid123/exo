# Illustrations des études de cas

`sh build.sh` prépare `dist/` pour Cloudflare Pages. C’est le seul répertoire à publier. Les sept fichiers WebP servis par le site se trouvent dans `/assets/etudes/`. L’affichage des études ne fait aucune requête vers un hébergeur d’images tiers. Le cadre d’écran partagé est distinct des sept illustrations, qui ne sont ni recadrées ni réencodées.

Le premier assemblage nécessite Node.js 20 ou plus récent et un accès réseau, sauf si les originaux sont déjà présents. `tools/vendor-etudes.mjs` vérifie la taille, le conteneur WebP et l’identité Git exacte de chaque fichier. En cas d’écart ou de fichier manquant, l’assemblage échoue avant publication. Le serveur `npm run dev` utilise les mêmes fichiers vérifiés.

Pour préparer une construction hors ligne, placer les sept WebP sous leurs noms de destination dans `assets/etudes/` ou définir `EXO_MEDIA_CACHE` vers un dossier local contenant les fichiers sous les noms sources listés dans le script. Ne pas publier ce cache. Après la construction, `node tools/vendor-etudes.mjs --verify-only` contrôle les sept fichiers de `dist` sans effectuer de téléchargement. Les contrôles de publication vérifient également les parcours internes, le sitemap et l’absence de références obsolètes dans les ressources livrées.
