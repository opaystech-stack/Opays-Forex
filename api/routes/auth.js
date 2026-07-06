import bcrypt from 'bcrypt';
import { z } from 'zod';
import { computeAccessVerdict } from '../lib/access.js';

// Client ID Google OAuth — doit correspondre à celui configuré dans Google Cloud Console
// et dans les variables d'env du frontend (VITE_GOOGLE_CLIENT_ID ou GOOGLE_CLIENT_ID).
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;

if (!GOOGLE_CLIENT_SECRET) {
  console.warn('[WARN] GOOGLE_CLIENT_SECRET non défini — la connexion Google échouera. ' +
    'Définissez cette variable dans Dokploy (Environment → GOOGLE_CLIENT_SECRET).');
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  agencyName: z.string().min(2).optional(),
});

export default async function authRoutes(app, opts) {
  // Register
  app.post('/register', async (request, reply) => {
    const body = registerSchema.parse(request.body);
    const { email, password, firstName, lastName, agencyName } = body;

    const existing = await app.pg.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return reply.status(409).send({ success: false, error: 'Email already registered' });
    }

    const client = await app.pg.connect();
    try {
      await client.query('BEGIN');

      let agencyId = null;
      if (agencyName) {
        const slug = agencyName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const agencyRes = await client.query(
          `INSERT INTO agencies (name, slug, email, is_active)
           VALUES ($1, $2, $3, true)
           ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
          [agencyName, `${slug}-${Date.now().toString(36)}`, email]
        );
        agencyId = agencyRes.rows[0].id;
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const userRes = await client.query(
        `INSERT INTO users (email, password_hash, first_name, last_name, role, agency_id, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING id, email, first_name, last_name, role, agency_id`,
        [email, passwordHash, firstName || '', lastName || '', agencyId ? 'agency_admin' : 'agent', agencyId]
      );

      const user = userRes.rows[0];
      if (agencyId) {
        await client.query('UPDATE agencies SET owner_id = $1 WHERE id = $2', [user.id, agencyId]);
        await autoEnableAllModules(client, agencyId);
      }

      await client.query('COMMIT');

      const token = app.jwt.sign({
        id: user.id,
        email: user.email,
        role: user.role,
        agency_id: user.agency_id,
      });

      reply.setCookie('token', token, { path: '/', httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 7 * 86400, signed: true });
      return { success: true, user: mapUser(user), token };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  });

  // Login
  app.post('/login', async (request, reply) => {
    const { email, password } = loginSchema.parse(request.body);

    const result = await app.pg.query(
      'SELECT id, email, password_hash, first_name, last_name, role, agency_id, is_active FROM users WHERE email = $1',
      [email]
    );

    if (result.rows.length === 0) {
      return reply.status(401).send({ success: false, error: 'Invalid credentials' });
    }

    const user = result.rows[0];
    if (!user.is_active) {
      return reply.status(403).send({ success: false, error: 'Account disabled' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return reply.status(401).send({ success: false, error: 'Invalid credentials' });
    }

    await app.pg.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);

    const token = app.jwt.sign({
      id: user.id,
      email: user.email,
      role: user.role,
      agency_id: user.agency_id,
    });

    reply.setCookie('token', token, { path: '/', httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 7 * 86400, signed: true });
    return { success: true, user: mapUser(user), token };
  });

  // Me
  app.get('/me', { preHandler: [app.authenticate] }, async (request) => {
    // Defensive SELECT: if the Z4 migration (paid_access columns) has not yet
    // been applied to the production database, fall back gracefully via COALESCE
    // so the API does not crash with a 500 / 42703 (column not found).
    let result;
    try {
      result = await app.pg.query(
        'SELECT id, email, first_name, last_name, role, agency_id, is_active, created_at, paid_access, paid_access_until FROM users WHERE id = $1',
        [request.user.id]
      );
    } catch (colErr) {
      // Column does not exist yet — fall back to base columns only.
      app.log.warn('[/me] paid_access columns missing, falling back to base query: ' + colErr.message);
      result = await app.pg.query(
        'SELECT id, email, first_name, last_name, role, agency_id, is_active, created_at FROM users WHERE id = $1',
        [request.user.id]
      );
    }
    if (result.rows.length === 0) {
      return { success: false, error: 'User not found' };
    }
    return { success: true, user: mapUser(result.rows[0]) };
  });

  // Google OAuth — Callback après redirection
  // L'utilisateur est redirigé ici par Google avec un code d'autorisation.
  // Le serveur échange ce code contre un token et connecte l'utilisateur.
  app.get('/google/callback', async (request, reply) => {
    const { code } = request.query;
    if (!code) {
      return reply.redirect('/register?error=missing_code');
    }

    try {
      // Résolution dynamique du domaine d'origine si PUBLIC_ORIGIN n'est pas défini
      const host = request.headers['x-forwarded-host'] || request.headers.host;
      let proto = request.headers['x-forwarded-proto'] || 'http';
      // Forcer https en production (hors localhost/127.0.0.1) pour éviter les incohérences HTTP/HTTPS de proxy
      if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
        proto = 'https';
      }
      const publicOrigin = process.env.PUBLIC_ORIGIN || `${proto}://${host}`;
      const redirectUri = `${publicOrigin}/api/auth/google/callback`;
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: GOOGLE_CLIENT_ID,
          client_secret: GOOGLE_CLIENT_SECRET || '',
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });

      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        app.log.error({ status: tokenRes.status, response: errText }, 'Google token exchange failed');
        return reply.redirect('/register?error=auth_failed');
      }

      const tokenData = await tokenRes.json();
      const idToken = tokenData.id_token;

      // Vérifier l'ID token via Google
      const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${idToken}`);
      if (!verifyRes.ok) {
        app.log.error({ status: verifyRes.status }, 'Google token verification failed');
        return reply.redirect('/register?error=auth_failed');
      }

      const payload = await verifyRes.json();

      // Vérifier que l'audience correspond à notre application
      if (payload.aud !== GOOGLE_CLIENT_ID) {
        return reply.redirect('/register?error=token_mismatch');
      }

      const email = payload.email;
      const firstName = payload.given_name || '';
      const lastName = payload.family_name || '';

      if (!email) {
        return reply.redirect('/register?error=no_email');
      }

      // Vérifier si l'utilisateur existe déjà
      let result = await app.pg.query('SELECT * FROM users WHERE email = $1', [email]);
      let user = result.rows[0];

      if (!user) {
        // Créer l'utilisateur et une agence par défaut
        const client = await app.pg.connect();
        try {
          await client.query('BEGIN');
          const slug = `${(firstName || 'opays').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agency'}-${Date.now().toString(36)}`;
          const agencyRes = await client.query(
            'INSERT INTO agencies (name, slug, email, is_active) VALUES ($1, $2, $3, true) RETURNING id',
            [`${firstName || 'Opays'}'s Agency`, slug, email]
          );
          const agencyId = agencyRes.rows[0].id;

          const randomPassword = Math.random().toString(36).slice(-16);
          const hash = await bcrypt.hash(randomPassword, 10);

          const newUserRes = await client.query(
            'INSERT INTO users (email, password_hash, first_name, last_name, role, agency_id, email_verified) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
            [email, hash, firstName, lastName, 'agency_admin', agencyId, true]
          );
          user = newUserRes.rows[0];

          await client.query('UPDATE agencies SET owner_id = $1 WHERE id = $2', [user.id, agencyId]);
          await autoEnableAllModules(client, agencyId);
          await client.query('COMMIT');
        } catch (e) {
          await client.query('ROLLBACK');
          throw e;
        } finally {
          client.release();
        }
      } else if (!user.agency_id) {
        // L'utilisateur existe déjà mais n'a plus d'agence (ex: nettoyage de base de données).
        // On lui en crée une par défaut pour éviter un état sans agence active.
        const client = await app.pg.connect();
        try {
          await client.query('BEGIN');
          const slug = `${(firstName || user.first_name || 'opays').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agency'}-${Date.now().toString(36)}`;
          const agencyRes = await client.query(
            'INSERT INTO agencies (name, slug, email, is_active) VALUES ($1, $2, $3, true) RETURNING id',
            [`${firstName || user.first_name || 'Opays'}'s Agency`, slug, email]
          );
          const agencyId = agencyRes.rows[0].id;

          await client.query('UPDATE users SET agency_id = $1 WHERE id = $2', [agencyId, user.id]);
          await client.query('UPDATE agencies SET owner_id = $1 WHERE id = $2', [user.id, agencyId]);
          await autoEnableAllModules(client, agencyId);
          await client.query('COMMIT');
          user.agency_id = agencyId;
        } catch (e) {
          await client.query('ROLLBACK');
          throw e;
        } finally {
          client.release();
        }
      }

      if (!user.is_active) {
        return reply.redirect('/register?error=account_disabled');
      }

      await app.pg.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);

      // Créer le token JWT et poser le cookie
      const token = app.jwt.sign({
        id: user.id,
        email: user.email,
        role: user.role,
        agency_id: user.agency_id,
      });

      reply.setCookie('token', token, {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 86400,
        signed: true,
      });

      // Rediriger vers l'application avec un paramètre qui force le
      // rechargement complet de la session côté client.
      return reply.redirect(`${publicOrigin}/app?google_auth=1`);
    } catch (err) {
      app.log.error(err, 'Google callback error');
      return reply.redirect('/register?error=server_error');
    }
  });

  // Switch active agency
  app.put('/switch-agency', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { agencyId } = request.body;
    const { rows } = await app.pg.query('SELECT id FROM agencies WHERE id = $1 AND (owner_id = $2 OR id = $3) LIMIT 1', [agencyId, request.user.id, request.user.agency_id]);
    if (rows.length === 0) return reply.status(403).send({ success: false, error: 'Agency not accessible' });
    await app.pg.query('UPDATE users SET agency_id = $1 WHERE id = $2', [agencyId, request.user.id]);
    const token = app.jwt.sign({
      id: request.user.id,
      email: request.user.email,
      role: request.user.role,
      agency_id: agencyId,
    });
    reply.setCookie('token', token, { path: '/', httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 7 * 86400, signed: true });
    return { success: true };
  });

  // Create new agency for current user
  app.post('/create-agency', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { name } = request.body || {};
    if (!name || name.length < 2) return reply.status(400).send({ success: false, error: 'Invalid agency name' });
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36)}`;
    const { rows } = await app.pg.query('INSERT INTO agencies (name, slug, email, owner_id, is_active) VALUES ($1, $2, $3, $4, true) RETURNING id', [name, slug, request.user.email, request.user.id]);
    const newAgencyId = rows[0].id;
    await app.pg.query('UPDATE users SET agency_id = $1 WHERE id = $2', [newAgencyId, request.user.id]);
    await autoEnableAllModules(app.pg, newAgencyId);
    const token = app.jwt.sign({
      id: request.user.id,
      email: request.user.email,
      role: request.user.role,
      agency_id: newAgencyId,
    });
    reply.setCookie('token', token, { path: '/', httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 7 * 86400, signed: true });
    return { success: true, agencyId: newAgencyId };
  });

  // Logout
  app.post('/logout', async (request, reply) => {
    reply.clearCookie('token', { path: '/' });
    return { success: true };
  });
}

function mapUser(row) {
  // Verdict d'accès calculé CÔTÉ SERVEUR (Z4, Property 4) : l'essai 30 jours et
  // l'accès payant sont évalués ici à partir de `created_at`/`paid_access` de
  // foxdb, puis exposés en champs additifs. Le client ne fait que les refléter.
  const verdict = computeAccessVerdict({
    createdAt: row.created_at,
    paidAccess: row.paid_access ?? false,
    paidAccessUntil: row.paid_access_until ?? null,
  });
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    role: row.role,
    agencyId: row.agency_id,
    isActive: row.is_active,
    createdAt: row.created_at,
    // Champs additifs d'accès (autorité serveur) :
    accessGranted: verdict.accessGranted,
    trialActive: verdict.trialActive,
    trialEndsAt: verdict.trialEndsAt,
    paidAccess: verdict.paidAccess,
  };
}

async function autoEnableAllModules(pgClient, agencyId) {
  const optionalModules = ['prets', 'dettes', 'taux_service', 'publication_whatsapp', 'commande_distance'];
  const additionalModules = ['transfert_argent', 'abonnements', 'billets_avion'];

  for (const mod of additionalModules) {
    await pgClient.query(
      `INSERT INTO module_entitlements (agency_id, module_name, granted)
       VALUES ($1, $2, true)
       ON CONFLICT (agency_id, module_name) DO UPDATE SET granted = true`,
      [agencyId, mod]
    );
  }

  for (const mod of [...optionalModules, ...additionalModules]) {
    await pgClient.query(
      `INSERT INTO module_states (agency_id, module_name, is_enabled)
       VALUES ($1, $2, true)
       ON CONFLICT (agency_id, module_name) DO UPDATE SET is_enabled = true`,
      [agencyId, mod]
    );
  }
}
