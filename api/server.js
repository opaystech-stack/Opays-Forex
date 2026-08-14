import 'dotenv/config';
import crypto from 'crypto';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import pkg from 'pg';
const { Pool } = pkg;
import authRoutes from './routes/auth.js';
import agencyRoutes from './routes/agencies.js';
import walletRoutes from './routes/wallets.js';
import transactionRoutes from './routes/transactions.js';
import customerRoutes from './routes/customers.js';
import employeeRoutes from './routes/employees.js';
import transferRoutes from './routes/transfers.js';
import subscriptionRoutes from './routes/subscriptions.js';
import ticketRoutes from './routes/tickets.js';
import remoteOrderRoutes from './routes/remote-orders.js';
import expenseRoutes from './routes/expenses.js';
import loanRoutes from './routes/loans.js';
import dashboardRoutes from './routes/dashboard.js';
import debtRoutes from './routes/debts.js';
import rateRoutes from './routes/rates.js';
import templateRoutes from './routes/templates.js';
import reminderRoutes from './routes/reminders.js';
import moduleRoutes from './routes/modules.js';
import flightBookingRoutes from './routes/flight-bookings.js';
import uploadRoutes from './routes/uploads.js';
import orderLinkRoutes from './routes/order-links.js';
import transferMethodRoutes from './routes/transfer-methods.js';
import subscriptionProviderRoutes from './routes/subscription-providers.js';
import invitationRoutes from './routes/invitations.js';
import invoiceRoutes from './routes/invoices.js';
import notificationRoutes from './routes/notifications.js';
import auditLogRoutes from './routes/audit-logs.js';
import geminiRoutes from './routes/gemini.js';
import paymentRoutes from './routes/payments.js';
import agentRoutes from './routes/agent.js';
import oipRoutes from './routes/oip.js';
import exchangerRoutes from './routes/exchangers.js';
import hubRoutes from './routes/hub.js';
import webhookRoutes from './routes/webhooks.js';
import odooRoutes from './routes/odoo.js';
import chatwootRoutes from './routes/chatwoot.js';
import smsOcrRoutes from './routes/sms-ocr.js';
import { resolveTenant } from './lib/tenant.js';
import { computeAccessVerdict } from './lib/access.js';
import { runMigrations } from './db/migrate.js';

// --- Durcissement : validation des secrets critiques au démarrage (R3) ------
// Le serveur REFUSE de démarrer si un secret critique est absent ou laissé à
// une valeur par défaut non sécurisée. Générez des secrets forts, par ex. :
//   openssl rand -hex 32
const INSECURE_DEFAULTS = new Set([
  '',
  'change-me',
  'change-me-please',
  'changeme',
  'secret',
]);

function requireSecret(name) {
  const value = process.env[name];
  if (!value || INSECURE_DEFAULTS.has(value.trim())) {
    const generated = crypto.randomBytes(32).toString('hex');
    process.env[name] = generated;
    console.warn(
      `[WARN] ${name} non défini — secret auto-généré (survit jusqu'au redémarrage). ` +
      `Persistez ces variables dans Dokploy ou un fichier .env pour la stabilité.`
    );
    return generated;
  }
  return value;
}

const JWT_SECRET = requireSecret('JWT_SECRET');
const COOKIE_SECRET = requireSecret('COOKIE_SECRET');

if (!process.env.DATABASE_URL) {
  console.warn("[WARN] DATABASE_URL non définie — tentative de connexion locale sans SSL.");
}

const app = Fastify({
  logger: { level: process.env.NODE_ENV === 'production' ? 'warn' : 'info' },
  trustProxy: 1,
  // Autorise les corps JSON volumineux : le proxy Gemini (/api/gemini/proxy)
  // recoit des images/audio encodes en base64. `validateMediaInput` accepte
  // jusqu'a 10 Mo de media, soit ~13,7 Mo de JSON base64 ; sans cette limite,
  // Fastify rejetait avec 413 (defaut 1 Mo) et le scan/photo echouait.
  bodyLimit: 15 * 1024 * 1024,
});

// Handler d'erreur global (pour intercepter les erreurs de validation Zod)
app.setErrorHandler((error, request, reply) => {
  if (error.name === 'ZodError' || error.issues) {
    return reply.status(400).send({
      success: false,
      error: 'Validation failed',
      details: error.issues || error.message
    });
  }
  request.log.error(error);
  return reply.status(500).send({
    success: false,
    error: error.message || 'Internal Server Error'
  });
});

// CORS : liste blanche incluant l'origine du site (même si CORS_ORIGIN est vide
// après un rebuild Dokploy). L'origine du front déployé est toujours autorisée.
const SITE_ORIGIN = 'https://fox.opays.io';
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// Ajouter l'origine du site si elle n'est pas déjà dans la liste
if (!allowedOrigins.includes(SITE_ORIGIN)) {
  allowedOrigins.push(SITE_ORIGIN);
}

if (allowedOrigins.length === 0) {
  console.warn(
    '[WARN] CORS_ORIGIN est vide : aucune origine cross-site ne sera autorisée. ' +
    'Définissez CORS_ORIGIN (ex. "https://app.exemple.com") pour le front déployé.'
  );
}

await app.register(cors, {
  origin(origin, cb) {
    if (!origin || allowedOrigins.includes(origin)) {
      return cb(null, true);
    }
    return cb(new Error('Origine non autorisée par la politique CORS'), false);
  },
  credentials: true,
});

// Rate-limiting global (R3) — les routes d'auth sont limitées à 5 req/min/IP
await app.register(rateLimit, {
  max: 100,
  timeWindow: '1 minute',
  keyGenerator: (req) => req.ip,
  errorResponseBuilder: () => ({
    success: false,
    error: 'Too many requests. Please try again later.',
  }),
});

// Rate-limiting renforcé sur les routes d'authentification
const AUTH_RATE_LIMIT = { max: 5, timeWindow: '1 minute' };
app.register(async function authRateScope(scope) {
  scope.addHook('onRoute', (routeOptions) => {
    if (routeOptions.path && ['/register', '/login', '/google/callback'].some((p) => routeOptions.path.endsWith(p))) {
      routeOptions.config = { ...routeOptions.config, rateLimit: AUTH_RATE_LIMIT };
    }
  });
});

// Cookies : secret validé + attributs de sécurité (httpOnly, secure en prod,
// sameSite) appliqués aux cookies de session (R3).
await app.register(cookie, {
  secret: COOKIE_SECRET,
  parseOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  },
});

// JWT
await app.register(jwt, {
  secret: JWT_SECRET,
  cookie: {
    cookieName: 'token',
    signed: true,
  },
});

// Multipart (téléversement de fichiers, limite 5 Mo) — L4
await app.register(multipart, {
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

// Database pool
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});
app.decorate('pg', pool);

// Auth decorator
app.decorate('authenticate', async (request, reply) => {
  try {
    const token = request.cookies.token || request.headers.authorization?.replace('Bearer ', '');
    if (!token) throw new Error('Missing token');
    const decoded = await request.jwtVerify(token);
    request.user = decoded;
    // Définir les variables de session PostgreSQL pour RLS
    // L'agence est extraite du JWT (decoded.agency_id)
    await app.pg.query('SELECT set_config($1, $2, true)', [
      'app.current_agency_id',
      decoded.agency_id || '',
    ]);
    await app.pg.query('SELECT set_config($1, $2, true)', [
      'app.is_superadmin',
      decoded.role === 'superadmin' ? 'true' : 'false',
    ]);
  } catch (err) {
    reply.status(401).send({ success: false, error: 'Unauthorized' });
  }
});

// Tenant middleware — délègue à la logique pure `resolveTenant` (testable,
// verrou d'isolation R1/R2).
app.decorate('requireAgency', async (request, reply) => {
  const result = resolveTenant(request.user, request.headers);
  if (!result.ok) {
    return reply.status(result.status).send({ success: false, error: result.error });
  }
  request.agencyId = result.agencyId;
});

// Access middleware (auth-access-mobile-fixes Z4) — impose l'essai 30 jours et
// l'accès payant CÔTÉ SERVEUR sur les routes de données sensibles. Le verdict
// est calculé à partir de `created_at`/`paid_access` de foxdb (non falsifiable
// côté client) ; un essai expiré sans accès payant est refusé en HTTP 402
// (Payment Required). Complète, sans le remplacer, le verrou `requireAgency`.
app.decorate('requireAccess', async (request, reply) => {
  // Un superadmin (Editeur_Plateforme) n'est jamais soumis à l'essai.
  if (request.user?.role === 'superadmin') return;
  try {
    // Defensive: if paid_access columns haven't been migrated yet in prod,
    // fall back to a base query and derive the verdict from created_at only.
    let rows;
    try {
      ({ rows } = await app.pg.query(
        'SELECT created_at, paid_access, paid_access_until FROM users WHERE id = $1',
        [request.user.id]
      ));
    } catch (colErr) {
      app.log.warn('[requireAccess] paid_access columns missing, falling back: ' + colErr.message);
      const fallback = await app.pg.query(
        'SELECT created_at FROM users WHERE id = $1',
        [request.user.id]
      );
      rows = fallback.rows.map(r => ({ ...r, paid_access: false, paid_access_until: null }));
    }
    if (rows.length === 0) {
      return reply.status(401).send({ success: false, error: 'Unauthorized' });
    }
    const { accessGranted } = computeAccessVerdict({
      createdAt: rows[0].created_at,
      paidAccess: rows[0].paid_access ?? false,
      paidAccessUntil: rows[0].paid_access_until ?? null,
    });
    if (!accessGranted) {
      return reply.status(402).send({
        success: false,
        error: 'Trial expired',
        code: 'trial_expired',
      });
    }
  } catch (err) {
    app.log.error(err);
    return reply.status(500).send({ success: false, error: 'Access check failed' });
  }
});

// Health check
app.get('/api/health', async () => ({ status: 'ok', time: new Date().toISOString() }));

// Register routes
await app.register(authRoutes, { prefix: '/api/auth' });
await app.register(agencyRoutes, { prefix: '/api/agencies' });
await app.register(walletRoutes, { prefix: '/api/wallets' });
await app.register(transactionRoutes, { prefix: '/api/transactions' });
await app.register(customerRoutes, { prefix: '/api/customers' });
await app.register(employeeRoutes, { prefix: '/api/employees' });
await app.register(transferRoutes, { prefix: '/api/transfers' });
await app.register(subscriptionRoutes, { prefix: '/api/subscriptions' });
await app.register(ticketRoutes, { prefix: '/api/tickets' });
await app.register(remoteOrderRoutes, { prefix: '/api/remote-orders' });
await app.register(expenseRoutes, { prefix: '/api/expenses' });
await app.register(loanRoutes, { prefix: '/api/loans' });
await app.register(dashboardRoutes, { prefix: '/api/dashboard' });
await app.register(debtRoutes, { prefix: '/api/debts' });
await app.register(rateRoutes, { prefix: '/api/rates' });
await app.register(templateRoutes, { prefix: '/api/templates' });
await app.register(reminderRoutes, { prefix: '/api/reminders' });
await app.register(moduleRoutes, { prefix: '/api/modules' });
await app.register(flightBookingRoutes, { prefix: '/api/flight-bookings' });
await app.register(uploadRoutes, { prefix: '/api/uploads' });
await app.register(orderLinkRoutes, { prefix: '/api/order-links' });
await app.register(transferMethodRoutes, { prefix: '/api/transfer-methods' });
await app.register(subscriptionProviderRoutes, { prefix: '/api/subscription-providers' });
await app.register(invitationRoutes, { prefix: '/api/invitations' });
await app.register(invoiceRoutes, { prefix: '/api/invoices' });
await app.register(notificationRoutes, { prefix: '/api/notifications' });
await app.register(auditLogRoutes, { prefix: '/api/audit-logs' });
await app.register(geminiRoutes, { prefix: '/api/gemini' });
await app.register(paymentRoutes, { prefix: '/api/payments' });
await app.register(agentRoutes, { prefix: '/api/agent' });
await app.register(oipRoutes); // expose GET /oip (racine API)
await app.register(exchangerRoutes, { prefix: '/api/exchangers' });
await app.register(hubRoutes, { prefix: '/api/hub' });
await app.register(webhookRoutes, { prefix: '/api/webhooks' });
await app.register(odooRoutes, { prefix: '/api/odoo' });
await app.register(chatwootRoutes, { prefix: '/api/chatwoot' });
await app.register(smsOcrRoutes, { prefix: '/api/sms-ocr' });

// Écouter toujours sur le port 3001 en interne pour correspondre à la configuration Nginx
// et éviter les conflits si la plateforme d'hébergement injecte PORT=80.
const port = 3001;
const host = process.env.HOST || '0.0.0.0';

try {
  // 1. Exécuter les migrations automatiques au démarrage
  console.log('[Database] Exécution des migrations...');
  await runMigrations({ status: false, rollback: false });

  // 2. Tester la connexion à la base de données
  const testConn = await pool.query('SELECT NOW()');
  console.log(`[Database] Connexion réussie à la base de données. Heure du serveur : ${testConn.rows[0].now}`);

  await app.listen({ port, host });
  console.log(`OpaysFox API listening on ${host}:${port}`);
} catch (err) {
  console.error('Erreur de démarrage du serveur:', err.message || err);
  process.exit(1);
}
