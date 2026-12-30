🇫🇷 Version française | [🇬🇧 English version](README.md)

---

# 🐝 HiveMind

> *Plateforme collaborative de résolution asynchrone de collections d'énigmes : collections partagées, rôles par collection, notes et tentatives immuables, import GPX et CSV. API Fastify et TypeScript, PostgreSQL avec Prisma, frontend Vue.js.*

![Node.js](https://img.shields.io/badge/Node.js-26-5FA04E?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![Vue.js](https://img.shields.io/badge/Vue.js-3-4FC08D?logo=vuedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)
[![CI](https://github.com/MarvinLeRouge/HiveMind/actions/workflows/ci.yml/badge.svg)](https://github.com/MarvinLeRouge/HiveMind/actions/workflows/ci.yml)
[![Backend coverage](https://img.shields.io/codecov/c/github/MarvinLeRouge/HiveMind?flag=backend&label=backend&logo=codecov)](https://app.codecov.io/gh/MarvinLeRouge/HiveMind)
[![Frontend coverage](https://img.shields.io/codecov/c/github/MarvinLeRouge/HiveMind?flag=frontend&label=frontend&logo=codecov)](https://app.codecov.io/gh/MarvinLeRouge/HiveMind)
[![License](https://img.shields.io/github/license/MarvinLeRouge/HiveMind?cacheSeconds=3600)](LICENSE)

## 💡 Concept

Les collections d'énigmes sont difficiles à résoudre seul. HiveMind permet à une équipe de les attaquer ensemble - en suivant qui travaille sur quoi, en consignant les observations et les tentatives de solution, et en progressant vers une réponse finale.

Le domaine est intentionnellement générique : séries de mystères en geocaching, défis CTF, puzzles d'escape room, chasses au trésor, ensembles de puzzles logiques - toute collection d'énigmes qui bénéficie d'un suivi collaboratif.

Chaque **Collection** contient des **Puzzles**. Chaque puzzle peut recevoir des **Notes** libres (observations, hypothèses) et des **Tentatives** (valeurs concrètes testées contre une URL de vérification optionnelle). Un système de **Templates** flexible permet à chaque collection d'exposer uniquement les champs pertinents pour son type d'énigme.

---

## 📊 Chiffres clés

| Métrique | Valeur |
|----------|--------|
| Endpoints API | 48 (auth, templates, collections, invitations, puzzles, notes, tentatives, import) |
| Couverture de tests backend | >= 97 % |
| Couverture de tests frontend | >= 92 % |
| Langues | FR, EN (préférence par utilisateur) |
| Tests E2E | 35 (auth, collections, puzzles, notes, tentatives, import) |

---

## 🎯 Fonctionnalités

- **Collections** - créer et nommer une collection d'énigmes, configurer les champs actifs
- **Puzzles** - ajouter des puzzles avec métadonnées optionnelles : coordonnées, difficulté/terrain, indice, spoiler, champs personnalisés
- **Notes** - observations libres par auteur, horodatées, sur chaque puzzle
- **Tentatives** - enregistrements immuables de valeurs testées, avec résultat succès/échec et commentaire optionnel
- **Checker URL** - associer un lien de vérification externe à un puzzle ; les valeurs tentées peuvent être vérifiées directement
- **Templates** - définir quels champs sont actifs sur les puzzles ; templates système fournis (`generic`, `geocaching`)
- **Collaboration** - inviter des membres par email ; les invités reçoivent un email avec des liens directs pour accepter ou décliner
- **Prise en charge non exclusive** - plusieurs membres peuvent se déclarer en train de travailler sur le même puzzle simultanément
- **Rôles** - rôles `owner` et `member` par collection ; les admins plateforme gèrent les templates système
- **Interface multilingue** - FR/EN ; la préférence de langue est stockée par utilisateur et synchronisée entre les sessions
- **Import GPX** - importer une pocket query Geocaching pour peupler automatiquement les puzzles avec coordonnées, difficulté, terrain et codes GC
- **Import CSV** - importer un tableur avec mapping flexible colonne vers champ
- **Vérification d'email** - activation du compte requise avant le premier login ; lien de vérification envoyé via Brevo SMTP
- **Auth JWT** - access token (15 min) + cookie httpOnly de refresh (7 jours)
- **Swagger UI** - documentation API interactive auto-générée sur `/docs` (développement uniquement ; désactivé en production)

---

## 🧱 Stack technique

| Couche | Technologie | |
|--------|-------------|--|
| Gestionnaire de paquets | pnpm workspaces | [![pnpm](https://img.shields.io/badge/pnpm-9-f69220?logo=pnpm)](https://pnpm.io) |
| Runtime | Node.js 26 LTS | [![Node.js](https://img.shields.io/badge/node-26%20LTS-brightgreen?logo=node.js)](https://nodejs.org) |
| Backend | Fastify 5 + TypeScript | [![Fastify](https://img.shields.io/badge/fastify-5-black?logo=fastify)](https://fastify.dev) |
| Validation | Zod + fastify-type-provider-zod | [![Zod](https://img.shields.io/badge/zod-4-3e67b1)](https://zod.dev) |
| ORM | Prisma 7 | [![Prisma](https://img.shields.io/badge/prisma-7-2d3748?logo=prisma)](https://prisma.io) |
| Base de données | PostgreSQL 16 | [![PostgreSQL](https://img.shields.io/badge/postgresql-16-336791?logo=postgresql)](https://www.postgresql.org) |
| Auth | JWT + cookie httpOnly | |
| Docs API | @fastify/swagger + Swagger UI | |
| Frontend | Vue 3 + Vite + Vue Router + Pinia | [![Vue.js](https://img.shields.io/badge/vue-3-42b883?logo=vue.js)](https://vuejs.org) |
| UI | Tailwind CSS + shadcn-vue | [![Tailwind](https://img.shields.io/badge/tailwind-4-38bdf8?logo=tailwindcss)](https://tailwindcss.com) |
| i18n | vue-i18n v11 (FR + EN) | |
| Client HTTP | ofetch | |
| Tests backend | Vitest + fastify.inject() | [![Vitest](https://img.shields.io/badge/vitest-5-6e9f18?logo=vitest)](https://vitest.dev) |
| Tests frontend | Vitest + Vue Test Utils | |
| Tests E2E | Playwright | [![Playwright](https://img.shields.io/badge/playwright-1-2ead33?logo=playwright)](https://playwright.dev) |
| Linting | ESLint + Prettier | |
| Pre-commit | Husky + lint-staged | |
| CI/CD | GitHub Actions | [![GitHub Actions](https://img.shields.io/badge/github%20actions-2088ff?logo=github-actions)](https://github.com/features/actions) |
| Conteneurs | Docker Compose | [![Docker](https://img.shields.io/badge/docker-compose-2496ed?logo=docker)](https://docs.docker.com/compose/) |
| Registre | GitHub Container Registry (GHCR) | |
| Production | VPS + Traefik + Let's Encrypt | |

---

## 🏗️ Architecture

Monorepo pnpm avec deux applications et un package partagé :

```
apps/
├── api/        # API Fastify : routes, controllers, services, repositories (Prisma)
└── web/        # Application Vue.js : pages, composants, stores Pinia
packages/
└── shared/     # Schémas Zod et types TypeScript utilisés par les deux
```

Les controllers restent légers, la logique métier est dans les services, et seuls les repositories accèdent à la base de données. Voir [docs/architecture.fr.md](docs/architecture.fr.md) pour la structure complète et les rôles, et [docs/adr/](docs/adr/) pour les décisions de conception.

---

## 🚀 Démarrage

**Prérequis :** Node.js 26, pnpm 9+, Docker avec Docker Compose, et un reverse proxy Traefik local avec l'entrée `/etc/hosts` décrite dans [docs/operations.fr.md](docs/operations.fr.md#developpement-local).

```bash
git clone https://github.com/MarvinLeRouge/HiveMind.git && cd HiveMind
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
pnpm --filter api exec prisma generate
docker compose up -d
docker compose exec backend pnpm --filter api exec prisma migrate deploy
docker compose exec backend pnpm --filter api exec prisma db seed
```

L'interface web est disponible sur `http://hivemind.marvinlerouge.local` et l'API sur `http://hivemind.marvinlerouge.local/api`. Connectez-vous avec le compte admin défini dans `apps/api/.env` (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`).

Pour lancer les tests, voir [docs/testing.fr.md](docs/testing.fr.md).

---

## 🗺️ Feuille de route

La V1 (backend), la V2 (frontend), la V3 (qualité et production) et les fonctionnalités de géolocalisation sont terminées. Voir [docs/roadmap.fr.md](docs/roadmap.fr.md) pour la liste complète des tâches.

---

## 📚 Documentation

| Document | Description |
|----------|-------------|
| [Architecture](docs/architecture.fr.md) | Structure du dépôt, couches backend, structure frontend, rôles |
| [Endpoints API](docs/api/api_endpoints.fr.md) | Référence complète des endpoints, groupés par domaine |
| [Guide développeur backend](docs/guides/backend_developer_guide.fr.md) | Conventions backend au quotidien, ajouter un endpoint |
| [Guide développeur frontend](docs/guides/frontend_developer_guide.fr.md) | Conventions frontend au quotidien, ajouter une page |
| [Guide utilisateur](docs/guides/user_guide.fr.md) | Utiliser HiveMind : collections, puzzles, notes, tentatives, import |
| [Tests](docs/testing.fr.md) | Configuration et commandes des tests backend, frontend et E2E |
| [Opérations](docs/operations.fr.md) | Installation locale, Docker, pipeline CI/CD, déploiement, sauvegarde |
| [Feuille de route](docs/roadmap.fr.md) | Tâches terminées, par version et par section |
| [Architecture Decision Records](docs/adr/) | Décisions de conception significatives, en anglais uniquement |
| [Design system](docs/design-system.fr.md) | Tokens OKLCH, dark mode, patterns d'accessibilité |
| [Contribuer](docs/i18n/fr/CONTRIBUTING.fr.md) | Comment contribuer, conventions de branches et commits |
| [Sécurité](docs/i18n/fr/SECURITY.fr.md) | Divulgation responsable et mesures de sécurité |
| [Changelog](CHANGELOG.md) | Généré automatiquement depuis l'historique Conventional Commits |

---

## 📝 À propos

HiveMind est un projet portfolio conçu pour explorer et démontrer le développement full-stack avec un écosystème Node.js moderne : Fastify pour une API performante et fortement typée, Prisma pour un accès ergonomique à la base de données, Vue 3 pour un frontend réactif, et GitHub Actions pour un pipeline CI/CD de qualité production.

La sécurité a été traitée comme une contrainte de premier ordre : le code a fait l'objet d'un audit OWASP Top 10 ayant abouti à des en-têtes HTTP de sécurité (Helmet, CSP), un rate limiting sur les endpoints sensibles, une invalidation côté serveur des refresh tokens et des correctifs CVE ciblés sur les dépendances transitives. La vérification d'email est imposée à l'inscription pour limiter les risques d'énumération de comptes et de spam.

La qualité du design a fait l'objet de deux passes : un sprint de polish (BLOCK-26) centré sur une palette OKLCH accessible, le dark mode et la mise en page mobile ; puis un audit formel avec le framework impeccable (BLOCK-27, score 14/20) ayant produit des tokens couleur sémantiques, des anneaux de focus conformes WCAG, un drag-and-drop accessible au clavier et le support de prefers-reduced-motion.

Le projet a été conçu avec un usage réel en tête - spécifiquement les séries de mystères en geocaching collaboratif - mais le modèle de domaine est intentionnellement générique et applicable à toute collection d'énigmes.

---

## 🤝 Contribuer

Voir [CONTRIBUTING.fr.md](docs/i18n/fr/CONTRIBUTING.fr.md) pour l'installation, les conventions de branches et de commits, et la checklist des pull requests.

---

## 📋 Licence

[MIT](LICENSE) - Jean Ceugniet
