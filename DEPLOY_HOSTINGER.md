# Deploying PDF Lite to Hostinger

PDF Lite runs as a single Node.js (`>=20`) Express process serving both `/api/*` and the compiled React SPA (`client/dist/`).

## 1. Create the MySQL Database in hPanel
1. Open **Databases → Management** in Hostinger hPanel.
2. Create a MySQL database and user (note `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`).
3. Leave `AUTO_INIT_SCHEMA=true` on first boot (or import `database/schema.sql` manually in phpMyAdmin).

## 2. Package the Deployment Archive
Build the archive with `package.json` directly at the root of the `.zip` (excluding `node_modules/`, `client/node_modules/`, `client/dist/`, `.env*`, and local logs):

```bash
zip -r pdf-lite-deploy.zip . \
  -x "node_modules/*" \
  -x "client/node_modules/*" \
  -x "client/dist/*" \
  -x ".env*" \
  -x "*.zip" \
  -x "*.log" \
  -x ".git/*" \
  -x "**/.DS_Store"
```

Verify `package.json` is at the archive root:

```bash
unzip -l pdf-lite-deploy.zip | head -n 20
```

## 3. Configure Hostinger Node.js App
- **Node.js version:** `20.x` or `22.x`
- **Build command:** `npm run build`
  - Uses `npm --prefix client install --include=dev && npm --prefix client run build` so Vite and TypeScript are installed even when `NODE_ENV=production`.
- **Start command:** `npm start`
- **Port:** Managed automatically via `process.env.PORT` (defaults to `8080`).

## 4. Environment Variables
Set these in Hostinger's Environment Variables panel:

```env
NODE_ENV=production
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=your_db_user
DB_PASSWORD=your_db_password
DB_NAME=your_db_name
AUTO_INIT_SCHEMA=true
JWT_SECRET=generate-a-unique-random-secret-at-least-32-chars-long
COOKIE_SECURE=true
ALLOW_REGISTRATION=true
```

> **Note:** Startup fails intentionally in production if `JWT_SECRET` is missing, shorter than 32 characters, or left at a development default.

## 5. Verify Health
Once started, check:

```text
GET https://your-domain.com/api/health
```

Expected response: `{"status":"ok","database":"connected"}`.
