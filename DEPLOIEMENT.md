# Déploiement — Scolango v2

Trois façons de déployer, de la plus simple à la plus manuelle. Dans tous les cas :
**HTTPS obligatoire** (le cookie de session est `Secure` en production) et **sauvegardes
automatisées** de PostgreSQL.

---

## 1. Docker Compose (recommandé sur VPS)

Prérequis : Docker Engine 24+ et le plugin Compose.

```bash
git clone https://github.com/Japhet1705/Scolango.git scolango && cd scolango
```

Créez un `.env` à la racine (jamais commité) :

```dotenv
POSTGRES_DB=scolango
POSTGRES_USER=scolango
POSTGRES_PASSWORD=<mot de passe fort>
JWT_SECRET=<openssl rand -hex 48>
WEB_ORIGIN=https://scolango.example.org
COOKIE_SECURE=true
DEMO_MODE=false
DEMO_PASSWORD=<mot de passe de secours, non utilisé si DEMO_MODE=false>
PORT=4000
```

Puis :

```bash
docker compose up -d --build
docker compose logs -f app        # attendre "Scolango API prête"
curl -fsS http://127.0.0.1:4000/api/health
```

Ce que fait l'image :
1. `npm ci` puis `npm run build` (domaine, base, API, front) ;
2. au démarrage : `prisma migrate deploy` dans `packages/db` ;
3. lance `node apps/api/dist/server.js` — l'API sert le front compilé sur la même origine ;
4. `HEALTHCHECK` sur `/api/health`.

Le service `db` est un PostgreSQL 16 avec volume `pgdata` et healthcheck ; l'application
attend que la base soit prête (`depends_on.condition: service_healthy`).

### Derrière un reverse proxy (Caddy / Nginx / Traefik)

Exemple Caddy :

```
scolango.example.org {
    reverse_proxy 127.0.0.1:4000
}
```

Renseignez `WEB_ORIGIN=https://scolango.example.org` et `COOKIE_SECURE=true` dans `.env`,
puis `docker compose up -d`.

### Premier administrateur

Le seed de démonstration **n'est pas exécuté en production**. Pour créer le premier compte,
le plus simple à ce stade est d'exécuter le seed dans un conteneur temporaire, avec un mot de
passe que vous choisissez :

```bash
docker compose run --rm -e DEMO_MODE=true -e DEMO_PASSWORD='<mot de passe fort>' app \
  sh -c "cd /app/packages/db && /app/node_modules/.bin/tsx prisma/seed.ts"
```

Puis reconnectez-vous et … remplacez le mot de passe (l'écran de gestion des comptes arrive en
phase 2 ; d'ici là, `DEMO_MODE=false` pour masquer les comptes de démonstration sur l'écran de
connexion).

### Sauvegardes

```bash
# Sauvegarde quotidienne à 02:30 (crontab -e)
30 2 * * * cd /srv/scolango && docker compose exec -T db pg_dump -U scolango -Fc scolango | gzip > /var/backups/scolango-$(date +\%F).dump.gz

# Restauration (à tester régulièrement)
gunzip -c /var/backups/scolango-2026-12-21.dump.gz | docker compose exec -T db pg_restore -U scolango -d scolango --clean --if-exists
```

Conservez les sauvegardes hors du serveur (S3, Backblaze, autre VPS). Une sauvegarde non
restaurée n'est pas une sauvegarde.

---

## 2. Installation manuelle sur VPS (sans Docker)

Prérequis : Ubuntu/Debian, Node.js 22+, PostgreSQL 16+, Nginx ou Caddy, un utilisateur non-root.

```bash
sudo -u postgres psql -c "CREATE ROLE scolango LOGIN PASSWORD '<mot de passe>';"
sudo -u postgres psql -c "CREATE DATABASE scolango OWNER scolango;"

git clone https://github.com/Japhet1705/Scolango.git /srv/scolango
cd /srv/scolango
cp .env.example .env    # adapter DATABASE_URL, JWT_SECRET, NODE_ENV=production, COOKIE_SECURE=true, WEB_ORIGIN=https://…
npm ci
npm run db:generate
npm run db:deploy
npm run build
```

Service systemd (`/etc/systemd/system/scolango.service`) :

```ini
[Unit]
Description=Scolango API
After=network.target postgresql.service

[Service]
Type=simple
User=scolango
WorkingDirectory=/srv/scolango
EnvironmentFile=/srv/scolango/.env
ExecStart=/usr/bin/node apps/api/dist/server.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now scolango
```

Reverse proxy TLS (Caddy) : `scolango.example.org { reverse_proxy 127.0.0.1:4000 }`.

Mise à jour : `git pull && npm ci && npm run db:deploy && npm run build && sudo systemctl restart scolango`.

---

## 3. Plateformes cloud (Railway / Render)

Le dépôt contient un `Dockerfile` autonome : créez un service depuis le dépôt, ajoutez un
service PostgreSQL managé et renseignez les variables suivantes :

| Variable | Exemple |
|---|---|
| `DATABASE_URL` | fournie par le service PostgreSQL |
| `JWT_SECRET` | `openssl rand -hex 48` |
| `NODE_ENV` | `production` |
| `WEB_ORIGIN` | `https://votre-service.up.railway.app` |
| `COOKIE_SECURE` | `true` |
| `DEMO_MODE` | `false` |
| `PORT` | `4000` |

Les migrations sont appliquées automatiquement au démarrage du conteneur
(`prisma migrate deploy`). Vérifiez que le healthcheck pointe sur `/api/health`.

---

## Variables d'environnement

| Variable | Obligatoire | Défaut | Rôle |
|---|---|---|---|
| `DATABASE_URL` | oui | — | Chaîne PostgreSQL |
| `JWT_SECRET` | oui | — | Signature des jetons d'accès (32 caractères minimum) |
| `NODE_ENV` | non | `development` | `production` active la CSP et le service du front compilé |
| `PORT` | non | `4000` | Port d'écoute de l'API |
| `ACCESS_TOKEN_TTL_SECONDS` | non | `900` | Durée du jeton d'accès |
| `REFRESH_TOKEN_TTL_DAYS` | non | `30` | Durée du cookie de session |
| `WEB_ORIGIN` | non | `http://localhost:5173` | Origine(s) autorisée(s) par CORS (liste séparée par des virgules) |
| `COOKIE_SECURE` | non | `false` | `true` derrière HTTPS (obligatoire en production) |
| `DEMO_MODE` | non | `false` | Expose les comptes de démo sur l'écran de connexion |
| `DEMO_PASSWORD` | non | `Scolango!2026` | Mot de passe des comptes de démonstration |

## Exploitation

- **Journal** : sortie JSON de Fastify (pino) sur stdout ; à collecter via `docker compose logs` ou journald.
- **Santé** : `GET /api/health` renvoie `{ status, db, version, demoMode, time }` (503 si la base est injoignable).
- **Migrations** : `npm run db:deploy` (ou automatique dans l'image Docker).
- **Après déploiement** : vérifier la connexion avec un compte réel, le tableau de bord, l'ouverture d'une fiche élève, puis la restauration d'une sauvegarde dans un environnement de test.
