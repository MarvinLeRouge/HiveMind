🇫🇷 Version française | [🇬🇧 English version](roadmap.md)

# HiveMind - Feuille de route

[← Retour au README](../README.fr.md)

---

### V1 - Backend

- [x] BLOCK-01 · Depot & README
- [x] BLOCK-02 · Monorepo & outillage
- [x] BLOCK-03 · Stack Docker de developpement
- [x] BLOCK-04 · Schema de base de donnees & Prisma
- [x] BLOCK-05 · API d'authentification (register, login, refresh, logout)
- [x] BLOCK-06 · API Templates
- [x] BLOCK-07 · API Collections
- [x] BLOCK-08 · API Invitations
- [x] BLOCK-09 · API Puzzles
- [x] BLOCK-10 · API Notes & Tentatives
- [x] BLOCK-11 · Import GPX
- [x] BLOCK-12 · Import CSV
- [x] BLOCK-13 · Passe qualite backend (couverture, JSDoc, Swagger)
- [x] BLOCK-14 · GitHub Actions CI + scaffold CD

### V2 - Frontend

- [x] BLOCK-15 · Setup Vue 3 (routing, Pinia, Tailwind, ofetch)
- [x] BLOCK-16 · UI Authentification (login, register)
- [x] BLOCK-17 · UI Collections (liste, creation, invitation)
- [x] BLOCK-18 · UI Puzzles (tableau, detail, notes, tentatives)
- [x] BLOCK-19 · UI Template builder
- [x] BLOCK-20 · Passe qualite frontend (couverture, a11y, responsive)
- [x] BLOCK-21 · Integration CI frontend + finalisation CD

### Fonctionnalites post-V2

- [x] BLOCK-i18n · Multilinguisme FR/EN (vue-i18n, langue stockee par utilisateur)
- [x] BLOCK-invitation-email · Emails d'invitation SMTP (Nodemailer, NoopMailer en CI)
- [x] BLOCK-claim-workers · Prise en charge non exclusive (table de jointure PuzzleWorker)
- [x] BLOCK-test-isolation · Base de donnees de test dediee (`HiveMind_test` + `DATABASE_URL_TEST`)

### V3 - Qualite & Production

- [x] BLOCK-22 · Suite E2E Playwright (35 tests, Chromium)
- [x] BLOCK-23 · Deploiement production (VPS, Traefik, GHCR, CD SSH)
- [x] BLOCK-24 · Sauvegardes PostgreSQL automatisees (cron quotidien, rotation 7j + 4s)
- [x] BLOCK-25 · Securisation (audit OWASP Top 10, Helmet/CSP, rate limiting, invalidation JWT cote serveur, correctifs CVE)
- [x] BLOCK-26 · Polish design & UX (palette OKLCH accessible, dark mode, responsive mobile, etats vides, gestion d'erreurs, micro-interactions)
- [x] BLOCK-27 · Audit design (impeccable - score 14/20, tokens couleur semantiques OKLCH, focus WCAG ring-2, drag-and-drop clavier, motion accessible)
- [x] BLOCK-28 · Verification d'email a l'inscription (token SHA-256, SMTP Brevo, page /verify-email, renvoi du lien)

## Section 5 - Maintenance

- [x] FIX-001 - Corriger les failles de fast-jwt (confusion d'algorithme critique, JWT non signes, contournement des claims)
- [x] FIX-002 - Corriger les failles de severite haute (XSS vue-i18n et Vue SSR, DoS zod, busboy et source-map-js, vite)
- [x] FIX-003 - Corriger les failles de severite moyenne et basse (fast-uri, glob, vitest, fastify, fast-xml-parser, csv-parse, postcss-selector-parser)
- [x] CI-001 - Lancer la CI sur la PR du bot changelog pour que son auto-merge aboutisse
- [x] FIX-004 - Retirer upgrade-insecure-requests de la CSP de l'API (Swagger UI local vide)
- [x] CHORE-001 - Ajouter la configuration Dependabot (npm, docker, github-actions)
- [x] CHORE-002 - Passer vitest et @vitest/coverage-v8 en version 5
- [x] TEST-001 - Combler les trous de couverture par fichier (tous les fichiers api et web a 80 % ou plus, code mort supprime)
- [x] CHORE-004 - Charger un fichier d'environnement de test local pour les tests api et refuser les bases hors test
- [x] CHORE-003 - Migrer vers Prisma 7 (prisma.config.ts, driver adapter ; PR Dependabot #145)
- [x] CHORE-005 - Charger la config prod uniquement depuis shared/env (le backend charge secrets.env), supprimer l'interpolation via compose/.env
- [x] FIX-005 - Déployer les images taguées avec le SHA du commit plutôt que `latest` (`IMAGE_TAG` n'était jamais fixé)
- [x] CHORE-006 - Aligner le runtime Node sur la 26 LTS (CI, images Docker, engines, @types/node, docs)
- [x] CHORE-007 - Ignorer les majeures Prisma dans Dependabot jusqu'à la migration Prisma 7 (CHORE-003)
- [x] FIX-006 - Corriger l'alerte ReDoS de effect (haute, tirée par @prisma/config de Prisma 6)
- [x] CI-002 - Passer chaque GitHub Action sur sa majeure actuelle épinglée par SHA de commit, workflow changelog sur Node 26, groupe Dependabot actions unique
- [x] CI-003 - Renommer le workflow de déploiement en build-push-deploy.yml, deux jobs explicites (Build & push, Deploy), sans changement fonctionnel
- [x] CHORE-008 - Mettre à jour l'outillage frontend : TypeScript 6.0, Vite 8, Vue Router 5, vue-tsc 3, ESLint 10 avec eslint-plugin-vue 10
- [x] CI-004 - Relever le seuil de couverture de 80 % à 85 % (seuils et docs)
- [x] CI-005 - Analyser les modifications indexées avec gitleaks dans le hook pre-commit
- [x] CI-006 - Un seul déploiement à la fois (groupe concurrency), pour que deux merges rapprochés ne suppriment plus les conteneurs l'un de l'autre
- [x] CHORE-009 - Ignorer la sortie de build de chaque package du workspace (`dist/`), pas seulement les deux apps
- [x] DOCS-001 - Rédiger le contexte produit (plateforme générique de résolution collaborative d'énigmes)
- [x] CHORE-010 - Migrer vers Tailwind CSS 4 et tailwind-merge 3 (remplace les PR Dependabot #157 et #156)
- [x] CI-007 - Construire l'application web en CI (vite build), pour qu'une mise à jour de dépendance qui casse le build de production fasse échouer la PR
- [x] DOCS-002 - Planifier la section géolocalisation (Section 6)
- [x] FIX-007 - Limiter le bouton Save du test e2e des notes à la liste des notes (conflit strict mode avec le bouton Save des coordonnées finales, E2E rouge sur main après FEAT-004)
- [x] FIX-008 - Afficher l'adresse sans recharger la page : la page du puzzle le recharge toutes les 3 s (20 fois au plus) tant que son géocodage est en attente
- [x] FIX-009 - Décoder les références de caractères numériques des fichiers GPX (c:geo écrit les émojis sous la forme `&#127907;`, les titres les affichaient tels quels)
- [x] DOCS-003 - Planifier les tâches des vues filtrées partageables (FEAT-016, FIX-010)
- [x] FIX-010 - Champs difficulté/terrain indépendants de la langue du navigateur (liste de 1 à 5 par pas de 0,5, libellés formatés selon la langue, l'API impose des pas de 0,5)
- [x] CHORE-011 - Modèle de pull request standard et règle de titre de PR dans CONTRIBUTING
- [x] CHORE-012 - Dependabot attend 7 jours avant de proposer une version tout juste publiée (`cooldown` sur chaque écosystème), contre les versions malveillantes ou instables reprises dès le premier jour ; les mises à jour de sécurité ne sont pas retardées
- [x] FIX-011 - Le test du formulaire de tentative soumet via `trigger('submit')` : jsdom 31.3 suit la spec et ne soumet jamais un formulaire hors du document, donc `requestSubmit()` cassait la mise à jour npm Dependabot
- [x] DOCS-004 - Aligner l'introduction du README sur les autres projets du portfolio (menu de langue, titre, accroche, badges de stack et de qualité, Concept) et rétablir les accents manquants du README français
- [x] DOCS-005 - Aligner les sections du README sur les autres projets du portfolio (noms, ordre, un pictogramme par section) et corriger les commandes d'installation locale (génération du client Prisma, version de Prisma du projet)
- [x] FIX-012 - Corriger les dépendances transitives vulnérables (mysql2, minimatch, semver) : overrides sur mysql2, à retirer quand Prisma ne figera plus la 3.24.4, et sur minimatch 10, à retirer quand editorconfig acceptera minimatch 11

## Section 6 - Géolocalisation

- [x] FEAT-001 - Coordonnées structurées : parser (API) et formateur (web) pour les notations géocaching et décimale, colonnes lat/lon, migrer les coordonnées en texte libre puis supprimer la colonne (valeurs non convertibles conservées dans la description)
- [x] FEAT-002 - Coordonnées et templates : coordonnées facultatives par défaut (Generic et snapshots avec code GC migrés), un template qui active le code GC ne peut pas désactiver les coordonnées, un code GC rend les coordonnées obligatoires
- [x] FEAT-003 - Appliquer dans l'API chaque mode de champ du template (required présent, disabled refusé en écriture, ignoré à l'import)
- [x] FEAT-004 - Coordonnées finales avec un statut (none, pending, validated) : proposition d'un membre verrouillée tant qu'elle est en attente, validation, rejet ou saisie directe par le propriétaire
- [x] FEAT-005 - Réécrire l'import GPX (geocaching.com et c:geo) : caches uniquement, nom de la cache comme titre, indice encodé, position publiée ou corrigée, mise à jour par code GC, rapport d'import
- [x] FEAT-006 - Géocodage inverse des coordonnées publiées avec Nominatim (tâche de fond, 1 requête/s, statut et nouvelles tentatives, attribution OSM)
- [x] FEAT-007 - Filtrer et regrouper les puzzles par pays, région et département
- [x] FEAT-008 - Vue carte d'une collection (positions publiées et finales)
- [x] FEAT-009 - Contraste des marqueurs de la carte : marqueurs plus grands avec anneau blanc et halo sombre, couleurs de statut fixes dans les deux thèmes, drapeau final lisible en mode sombre, tuiles assombries en mode sombre
- [x] FEAT-010 - Couleurs de la carte : puzzles résolus et vérifiés dans une couleur distincte des non résolus (rouge/orange non résolus, verts résolus, coche sur les vérifiés, drapeau final vert si validé, gris en attente)
- [x] FEAT-011 - Regrouper les marqueurs proches sur la carte (leaflet.markercluster 1.x, versions majeures ignorées par Dependabot) : bulles avec le nombre, vertes quand tous les puzzles regroupés sont résolus ; lignes finales tracées seulement quand leurs deux extrémités sont hors des bulles
- [x] FEAT-012 - Marqueurs de carte selon le type de position : rond de statut à la position publiée ; coordonnées finales confirmées en un seul rond coché à la position finale (position publiée dans la bulle) ; proposition en attente en rond creux à bord pointillé, relié à la position publiée par un trait pointillé. La coche signifie désormais coordonnées finales confirmées ; vérifié garde son vert foncé
- [x] FEAT-013 - Analyse de l'import GPX : mode à blanc renvoyant un rapport par puzzle (nouveau, mis à jour avec ses changements, inchangé, problème avec sa raison), doublons détectés dans le fichier
- [x] FEAT-014 - Écran d'import GPX sur la page de la collection (propriétaire) : dépôt du fichier, rapport d'analyse, confirmation
- [x] FEAT-015 - Import CSV : écran de correspondance des colonnes et mise à jour des puzzles existants au lieu de doublons (priorité basse)
- [x] FEAT-016 - Filtres de localisation et vue carte conservés dans l'URL (favoris, partage)
