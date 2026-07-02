import { useEffect, useCallback } from 'react';
import { supabase } from '../services/supabase';
import { apiProvider, SESSION_UNKNOWN } from '../services/dataProvider';
import {
  isAuthorized,
  isValidRole,
} from '../utils/authorization';
import {
  isAccessGranted,
  isAdmin as isProfileAdmin,
  isRlsDenied,
  LOAD_TIMEOUT_MS,
} from '../utils/accessControl';
import {
  validateProofSubmission,
  buildReceiptPath,
  buildProofRecord,
} from '../utils/paymentProof';

// --- auth-access-mobile-fixes (Z2) ------------------------------------------
// URL du script Google Identity Services (GIS) préchargé sur les pages d'auth.
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GIS_SCRIPT_ID = 'gsi-client-script';
const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '234409145334-fdvn7490d4avgf4ud437abmps192j2cd.apps.googleusercontent.com';
// Délai de sécurité anti-blocage : si aucun `callback` GIS n'arrive (pop-up
// bloquée), `signInWithGoogle()` se résout avec une erreur explicite au lieu de
// rester en chargement infini. Configurable via `VITE_GOOGLE_AUTH_TIMEOUT_MS`.
//
// Bug C : 15 s s'avéraient trop courts en production pour un utilisateur qui
// doit choisir un compte Google parmi plusieurs, valider un nouveau compte, ou
// subit une connexion lente : la garde se déclenchait prématurément ("La fenêtre
// Google ne s'est pas ouverte") alors que la pop-up s'ouvrait correctement.
// On monte à 60 s en production. En environnement de test, on reste court
// (500 ms) pour que la Promise se résolve dans la fenêtre de race des tests.
const GOOGLE_AUTH_TIMEOUT_MS = (() => {
  const raw = Number(import.meta.env?.VITE_GOOGLE_AUTH_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw > 0) return raw;
  return typeof process !== 'undefined' && (process.env?.NODE_ENV === 'test' || process.env?.VITEST) ? 500 : 60000;
})();

// Helpers de repli mock localStorage (mode démo / sans Supabase). Définis au
// niveau module afin d'être accessibles depuis tous les handlers (createOrderLink,
// revokeOrderLink, ...) et pas seulement depuis l'effet de chargement initial.
const readMock = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};
const writeMock = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* no-op : quota / environnement sans localStorage */
  }
};

/**
 * Hook d'authentification — extrait de AppContext.jsx.
 *
 * Gère toute la logique auth : session, signUp, signIn, signInWithGoogle,
 * logOut, loginAsDemo, loadProfile, submitPaymentProof, switchAgency,
 * createAgency, hasPermission, isAdmin.
 *
 * @param {Object} options
 * @param {boolean} options.isApiBackend - Si le backend API Fastify est actif
 * @param {Function} options.setLanguage - Setter de la langue (AppContext)
 * @param {Function} options.fetchData - Recharge toutes les données (AppContext)
 * @param {Function} options.setCurrentAgency - Setter de l'agence courante
 * @param {Function} options.setPlatformAgencies - Setter de la liste des agences
 * @param {Array} options.platformAgencies - Liste des agences
 * @param {Object|null} options.currentAgency - Agence courante
 * @param {Array} options.employees - Liste des employés
 * @param {Function} options.updateLocalMock - Sauvegarde localStorage mock
 * @param {Object} options.authState - Objet contenant les états auth partagés
 * @param {Object|null} options.authState.user
 * @param {Function} options.authState.setUser
 * @param {boolean} options.authState.authChecked
 * @param {Function} options.authState.setAuthChecked
 * @param {boolean} options.authState.loading
 * @param {Function} options.authState.setLoading
 * @param {boolean} options.authState.isUsingMock
 * @param {Function} options.authState.setIsUsingMock
 * @param {string} options.authState.profileStatus
 * @param {Function} options.authState.setProfileStatus
 * @param {Object|null} options.authState.profilAcces
 * @param {Function} options.authState.setProfilAcces
 * @param {string|null} options.authState.accessError
 * @param {Function} options.authState.setAccessError
 */
export function useAuth({
  isApiBackend,
  setLanguage,
  fetchData,
  setCurrentAgency,
  setPlatformAgencies,
  platformAgencies,
  currentAgency,
  employees,
  updateLocalMock,
  authState,
}) {
  const {
    user, setUser,
    authChecked, setAuthChecked,
    loading, setLoading,
    isUsingMock, setIsUsingMock,
    profileStatus, setProfileStatus,
    profilAcces, setProfilAcces,
    accessError, setAccessError,
  } = authState;

  // ==========================================================================
  // GIS SCRIPT PRELOAD
  // ==========================================================================
  // Préchargement de Google Identity Services au montage (chemin API). Charger
  // le script en amont permet, au clic, d'invoquer `requestAccessToken()` de
  // façon SYNCHRONE dans le geste utilisateur (sans `await` préalable), ce qui
  // évite que la pop-up soit bloquée par les navigateurs mobiles.
  useEffect(() => {
    if (!isApiBackend) return;
    if (typeof document === 'undefined') return;
    if (window.google?.accounts?.oauth2) return;
    if (document.getElementById(GIS_SCRIPT_ID)) return;
    const script = document.createElement('script');
    script.id = GIS_SCRIPT_ID;
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    document.body.appendChild(script);
  }, [isApiBackend]);

  // ==========================================================================
  // HELPERS
  // ==========================================================================
  const getAppBaseUrl = useCallback(() => {
    const candidates = [
      import.meta.env.VITE_APP_URL,
      import.meta.env.VITE_PUBLIC_SITE_URL,
      import.meta.env.VITE_SITE_URL,
      import.meta.env.VITE_DOMAIN,
    ];

    for (const candidate of candidates) {
      if (!candidate) continue;

      const normalized = candidate.trim().replace(/\/+$/, '');
      if (/^https?:\/\//i.test(normalized)) {
        return normalized;
      }

      return `https://${normalized}`;
    }

    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }

    return 'https://fox.opays.io';
  }, []);

  // ==========================================================================
  // AUTH SESSION — useEffect d'écoute des changements d'auth
  // ==========================================================================
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */

    // Forcer un rechargement complet après Google OAuth callback
    // Le cookie JWT est posé par le serveur mais le navigateur n'a pas
    // encore fini de le stocker quand React se monte. On attend 2s
    // puis on recharge la page : le cookie sera disponible et getSession()
    // le détectera normalement.
    if (window.location.search.includes('google_auth')) {
      window.history.replaceState({}, document.title, window.location.pathname);
      setLoading(true);
      setTimeout(() => {
        window.location.reload();
      }, 2000);
      return;
    }

    // --- Backend API Fastify : session restaurée depuis le cookie JWT -------
    if (isApiBackend) {
      let active = true;
      apiProvider.auth.getSession().then((sessionResult) => {
        if (!active) return;
        // Z1 — Ne JAMAIS déconnecter sur un aléa réseau transitoire. `getSession()`
        // renvoie `SESSION_UNKNOWN` quand l'état n'a pas pu être tranché (réseau) :
        // on conserve alors l'utilisateur courant. Un 401 confirmé renvoie `null`
        // (déconnexion), un succès renvoie l'utilisateur restauré.
        setUser((prev) => {
          if (prev?.isDemo) return prev;
          if (sessionResult === SESSION_UNKNOWN) return prev;
          return sessionResult;
        });
        setAuthChecked(true);
        setLoading(false);
      });
      return () => { active = false; };
    }

    if (!supabase) {
      setAuthChecked(true);
      setLoading(false);
      return;
    }

    // Get active session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser((prev) => (prev?.isDemo ? prev : (session?.user ?? null)));
      setAuthChecked(true);
    });

    // Listen to changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser((prev) => (prev?.isDemo ? prev : (session?.user ?? null)));
      setAuthChecked(true);
    });
    /* eslint-enable react-hooks/set-state-in-effect */

    return () => {
      subscription?.unsubscribe();
    };
  }, []);

  // ==========================================================================
  // DEBUG FORCE DEMO
  // ==========================================================================
  // Accès de test (local) : si l'URL contient `?debug_force_demo`, on connecte
  // automatiquement en mode démo. Cela permet d'ouvrir directement les espaces
  // protégés (ex. /admin, /admin-plateforme) via un lien, sans session réelle.
  // En production, ce paramètre n'est volontairement jamais présent dans les
  // parcours normaux ; le mode démo n'expose que des données fictives.
  useEffect(() => {
    try {
      if (
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).has('debug_force_demo')
      ) {
        // Bascule unique en mode démo à l'initialisation (synchronisation
        // volontaire depuis l'URL).
        /* eslint-disable react-hooks/set-state-in-effect */
        setUser({ email: 'demo@opays.com', id: 'demo-user', isDemo: true });
        setAuthChecked(true);
        /* eslint-enable react-hooks/set-state-in-effect */
      }
    } catch {
      /* no-op */
    }
  }, []);

  // ==========================================================================
  // SIGN UP
  // ==========================================================================
  const signUp = async (email, password, metadata = {}) => {
    if (isApiBackend) {
      const res = await apiProvider.auth.signUp(email, password, metadata);
      if (res.success && res.user) { setUser(res.user); setAuthChecked(true); }
      return res;
    }
    if (!supabase) return { success: false, error: 'Supabase non configuré' };
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: getAppBaseUrl(),
          data: metadata,
        }
      });
      if (error) throw error;
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err.message };
    }
  };

  // ==========================================================================
  // SIGN IN
  // ==========================================================================
  const signIn = async (email, password) => {
    if (isApiBackend) {
      try {
        const res = await apiProvider.auth.signIn(email, password);
        if (res.success && res.user) { setUser(res.user); setAuthChecked(true); }
        return res;
      } catch (err) {
        return { success: false, error: err.message || "Erreur de connexion" };
      }
    }
    if (!supabase) return { success: false, error: 'Supabase non configuré' };
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err.message };
    }
  };

  // ==========================================================================
  // SIGN IN WITH GOOGLE
  // ==========================================================================
  const signInWithGoogle = async () => {
    // --- Backend API Fastify : redirection OAuth standard ---
    // Pas de pop-up, pas de One Tap, pas de GIS. L'utilisateur est redirigé
    // vers Google, choisit son compte, et Google le redirige vers notre serveur
    // qui échange le code contre un token et pose le cookie JWT.
    if (isApiBackend) {
      const redirectUri = `${window.location.origin}/api/auth/google/callback`;
      const googleAuthUrl =
        `https://accounts.google.com/o/oauth2/v2/auth` +
        `?client_id=${encodeURIComponent(GOOGLE_CLIENT_ID)}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
        `&response_type=code` +
        `&scope=${encodeURIComponent('openid email profile')}` +
        `&access_type=offline` +
        `&prompt=select_account`;

      window.location.href = googleAuthUrl;
      return { success: true, redirect: true };
    }

    if (!supabase) return { success: false, error: 'Supabase non configuré' };
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getAppBaseUrl()
        }
      });
      if (error) throw error;
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err.message };
    }
  };

  // ==========================================================================
  // LOG OUT
  // ==========================================================================
  const logOut = async () => {
    if (isApiBackend && !user?.isDemo) {
      await apiProvider.auth.signOut();
      setUser(null);
      return { success: true };
    }
    if (!supabase || user?.isDemo) {
      setUser(null);
      return { success: true };
    }
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setUser(null);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  };

  // ==========================================================================
  // LOGIN AS DEMO
  // ==========================================================================
  const loginAsDemo = () => {
    setUser({ email: 'demo@opays.com', id: 'demo-user', isDemo: true });
    setAuthChecked(true);
  };

  // ==========================================================================
  // LOAD PROFILE (Profil_Accès)
  // ==========================================================================
  // Charge le Profil_Accès de l'Utilisateur courant (spec paid-access-control).
  //
  // PRINCIPE : toute incertitude ⇒ accès refusé. Le chargement est protégé par
  // un délai de 10 s via Promise.race ; un échec ou un dépassement de délai place
  // `profileStatus` à 'error' (traité comme NON autorisé par le gating, R2.4).
  //
  // Mode démo / Supabase non configuré : accès accordé localement, AUCUN appel
  // réseau (préserve le mode démo existant, R2.1).
  const loadProfile = useCallback(async () => {
    // Mode démo ou Supabase absent : accès local accordé sans appel réseau.
    if (!supabase || user?.isDemo) {
      setProfilAcces({ acces_autorise: true, role: 'user' });
      setProfileStatus('ready');
      return;
    }

    // Pas d'utilisateur authentifié : aucun profil à charger.
    if (!user) {
      setProfilAcces(null);
      setProfileStatus('error');
      return;
    }

    if (isApiBackend) {
      // Z4 : le verdict d'accès est calculé CÔTÉ SERVEUR et renvoyé par
      // /api/auth/me (champ `accessGranted`). Le client ne fait que le refléter
      // (autorité non falsifiable). Repli rétro-compatible sur `isActive` si le
      // serveur n'expose pas encore le verdict.
      const serverVerdict =
        typeof user.accessGranted === 'boolean'
          ? user.accessGranted
          : (user.isActive ?? true);
      setProfilAcces({
        id: user.id,
        user_id: user.id,
        role: user.role === 'superadmin' ? 'admin' : (user.role === 'agency_admin' ? 'admin' : 'user'),
        acces_autorise: serverVerdict,
        // Verdict serveur explicite (consommé en priorité par isAccessGranted).
        accessGranted: serverVerdict,
        trialActive: user.trialActive,
        trialEndsAt: user.trialEndsAt ?? null,
        paidAccess: user.paidAccess ?? false,
        createdAt: user.createdAt,
        created_at: user.createdAt,
      });
      setProfileStatus('ready');
      return;
    }

    setProfileStatus('loading');

    // Garde de délai 10 s (R2.4) : le timeout rejette pour forcer le refus.
    let timeoutId;
    const timeout = new Promise((_, reject) => {
      timeoutId = setTimeout(
        () => reject(new Error('profile_load_timeout')),
        LOAD_TIMEOUT_MS,
      );
    });

    const query = supabase
      .from('access_profiles')
      .select('*')
      .eq('user_id', user.id)
      .single();

    try {
      const { data, error } = await Promise.race([query, timeout]);
      if (error) throw error;
      setProfilAcces(data ?? null);
      setProfileStatus('ready');
    } catch (err) {
      // Échec du chargement ou délai dépassé ⇒ accès refusé (R1.9, R2.4).
      console.error('Échec du chargement du Profil_Accès:', err?.message || err);
      setProfilAcces(null);
      setProfileStatus('error');
    } finally {
      clearTimeout(timeoutId);
    }
  }, [user]);

  // ==========================================================================
  // SUBMIT PAYMENT PROOF
  // ==========================================================================
  // Soumet une Preuve_Paiement (spec paid-access-control, R5).
  //
  // FLUX déterministe :
  //   1. Validation pure préalable via `validateProofSubmission` (mode, reçu,
  //      format, taille). Toute soumission invalide est refusée AVANT tout effet
  //      de bord, sans téléversement ni insertion (R5.1, R5.3–R5.6).
  //   2. Téléversement du Reçu dans le bucket privé `receipts` au chemin
  //      `buildReceiptPath(user.id, file.name)` (R5.2). UPLOAD D'ABORD.
  //   3. Insertion de l'enregistrement de preuve (`buildProofRecord`) dans la
  //      table `payment_proofs` AVEC le statut `en_attente` (R5.1, R5.8).
  //      INSERT ENSUITE.
  //
  // En cas d'échec du téléversement : AUCUNE insertion, retour d'une erreur
  // invitant à réessayer (R5.7). En cas de succès : confirmation < 5 s (R5.9).
  //
  // Mode démo / Supabase absent : succès simulé localement, aucun appel réseau
  // (préserve le mode démo existant) — la validation pure reste appliquée.
  const submitPaymentProof = async ({ mode, reference, file } = {}) => {
    // 1. Validation pure préalable (aucun effet de bord si invalide).
    const validation = validateProofSubmission({ mode, file });
    if (!validation.ok) {
      return { success: false, error: validation.message, code: validation.code };
    }

    // Backend API Fastify (L4) : téléversement via volume Dokploy, jamais Supabase.
    if (isApiBackend) {
      if (!user) return { success: false, error: 'Utilisateur non authentifié' };
      try {
        const uploaded = await apiProvider.storage.upload(file, 'payment_proof');
        const recuPath = uploaded?.id ? `uploads/${uploaded.id}` : buildReceiptPath(user.id, file.name);
        return {
          success: true,
          data: buildProofRecord({ userId: user.id, mode, reference, recuPath }),
        };
      } catch (err) {
        console.error('Échec du téléversement via API:', err?.message || err);
        return { success: false, error: err?.message || String(err), code: 'error_upload' };
      }
    }

    // Mode démo ou Supabase non configuré : succès simulé, aucun appel réseau.
    if (!supabase || user?.isDemo) {
      return {
        success: true,
        data: buildProofRecord({
          userId: user?.id ?? 'demo-user',
          mode,
          reference,
          recuPath: buildReceiptPath(user?.id ?? 'demo-user', file.name),
        }),
      };
    }

    if (!user) {
      return { success: false, error: 'Utilisateur non authentifié' };
    }

    const recuPath = buildReceiptPath(user.id, file.name);

    // 2. Téléversement du Reçu dans le Stockage_Reçus (UPLOAD D'ABORD, R5.2).
    try {
      const { error: uploadError } = await supabase.storage
        .from('receipts')
        .upload(recuPath, file, {
          contentType: file.type,
          upsert: false,
        });
      // Échec d'upload ⇒ aucun insert, message d'erreur (R5.7, clé payment.error_upload).
      if (uploadError) {
        console.error('Échec du téléversement du reçu:', uploadError.message);
        return { success: false, error: uploadError.message, code: 'error_upload' };
      }
    } catch (err) {
      console.error('Échec du téléversement du reçu:', err?.message || err);
      return { success: false, error: err?.message || String(err), code: 'error_upload' };
    }

    // 3. Insertion de l'enregistrement de preuve (INSERT ENSUITE, R5.1, R5.8).
    try {
      const record = buildProofRecord({ userId: user.id, mode, reference, recuPath });
      const { data, error } = await supabase
        .from('payment_proofs')
        .insert([record])
        .select();
      if (error) throw error;
      // Confirmation de réception en cas de succès (R5.9).
      return { success: true, data: data?.[0] ?? record };
    } catch (err) {
      console.error('Échec de l\'enregistrement de la preuve de paiement:', err?.message || err);
      return { success: false, error: err?.message || String(err) };
    }
  };

  // ==========================================================================
  // SWITCH AGENCY
  // ==========================================================================
  const switchAgency = async (agency) => {
    setCurrentAgency(agency);
    if (isApiBackend && agency?.id) {
      try {
        const res = await apiProvider.auth.switchAgency(agency.id);
        if (!res.success) {
          console.error('switchAgency API error:', res.error);
          return { success: false, error: res.error || "Échec du changement d'agence." };
        }
        // Session mise à jour côté serveur (cookie ré-émis) : on rafraîchit
        try {
          const sess = await apiProvider.auth.getSession();
          if (sess && sess !== SESSION_UNKNOWN) setUser(sess);
        } catch { /* sera resynchronisé au prochain bootstrap */ }
      } catch (err) {
        console.error('switchAgency API exception:', err);
        return { success: false, error: err.message };
      }
    }
    await fetchData();
    return { success: true };
  };

  // ==========================================================================
  // CREATE AGENCY
  // ==========================================================================
  const createAgency = async (opts) => {
    const name = typeof opts === 'string' ? opts : (opts?.name || '');
    const slug = typeof opts === 'object' ? (opts?.slug || null) : null;
    const description = typeof opts === 'object' ? (opts?.description || null) : null;
    if (!name.trim()) return { success: false, error: "Le nom de l'agence est requis." };
    if (isApiBackend) {
      try {
        const res = await apiProvider.auth.createAgency(name);
        if (!res.success) return { success: false, error: res.error || "Échec de la création de l'agence." };
        // L'agence active a changé côté serveur (cookie ré-émis) : on rafraîchit
        // la session puis toutes les données (agence courante incluse).
        try {
          const sess = await apiProvider.auth.getSession();
          if (sess && sess !== SESSION_UNKNOWN) setUser(sess);
        } catch { /* la session sera resynchronisée au prochain bootstrap */ }
        await fetchData();
        // Trouver la nouvelle agence dans la liste rafraîchie
        const newAgency = platformAgencies.find(a => a.name === name.trim());
        if (newAgency) {
          setCurrentAgency(newAgency);
        }
        return { success: true, data: newAgency || null };
      } catch (err) {
        console.error('Erreur API Fastify (createAgency):', err);
        return { success: false, error: err.message };
      }
    }
    if (isUsingMock) {
      const newAgency = {
        id: `agency_${Date.now()}`,
        name,
        slug: slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        description,
        state: 'active',
        owner_id: user?.id || 'demo-owner',
        created_at: new Date().toISOString()
      };
      const updatedAgencies = [...platformAgencies, newAgency];
      setPlatformAgencies(updatedAgencies);
      updateLocalMock('forex_agencies_list', updatedAgencies);
      setCurrentAgency(newAgency);
      return { success: true, data: newAgency };
    }
    try {
      const insertData = { name, owner_id: user.id, state: 'active' };
      if (slug) insertData.slug = slug;
      if (description) insertData.description = description;
      const { data, error } = await supabase.from('agencies').insert([insertData]).select();
      if (error) throw error;
      const agencyRes = await supabase.from('agencies').select('*').order('created_at', { ascending: true });
      if (!agencyRes.error) {
        setPlatformAgencies(agencyRes.data || []);
      }
      const created = data?.[0];
      if (created) {
        setCurrentAgency(created);
      }
      return { success: true, data: created };
    } catch (err) {
      console.error('Error creating agency:', err);
      return { success: false, error: err.message };
    }
  };

  // ==========================================================================
  // PERMISSIONS (hasPermission, isAdmin)
  // ==========================================================================
  // Compte_Employé de l'Utilisateur courant dans l'agence courante.
  const currentMembership =
    user ? employees.find((m) => m && m.user_id === user.id) || null : null;

  // Rôle effectif : membership explicite, sinon Propriétaire_Agence si l'utilisateur
  // est le propriétaire de l'agence (ou en mode démo). Sert de base au calcul des
  // permissions effectives (Req 2.2).
  const currentRole = (() => {
    if (currentMembership && isValidRole(currentMembership.role)) {
      return currentMembership.role;
    }
    if (user?.isDemo) return 'proprietaire';
    if (currentAgency && user && currentAgency.owner_id === user.id) return 'proprietaire';
    return null;
  })();

  // Décision d'autorisation pour une Permission donnée (Req 2.3, 2.4, 2.9).
  const hasPermission = (permission) => {
    if (!currentRole) return false;
    return isAuthorized(
      currentRole,
      currentMembership?.permission_grants || [],
      currentMembership?.permission_denies || [],
      permission,
    );
  };

  // isAdmin (Bug A) : expose un booléen correct pour l'accès à la Console_Admin.
  // Cause racine : la fonction pure `isAdmin(profile)` de accessControl.js
  // n'accepte que `profile.role === 'admin'` et retourne `false` si elle est
  // appelée sans argument. Or, en base, le rôle des créateurs d'agence est
  // `agency_admin` ou `superadmin`, et l'UI appelait `isAdmin()` (sans profil).
  // Ce wrapper contextuel reconnait tous les cas réels :
  //   - rôle serveur `superadmin` / `agency_admin` (user.role renvoyé par /me) ;
  //   - rôle effectif d'agence `proprietaire` (Propriétaire_Agence, Req 2.2) ;
  //   - verdict de la fonction pure sur `profilAcces.role === 'admin'`
  //     (rétro-compatibilité, y compris mode démo) ;
  //   - mode démo explicite.
  // Signature tolérante : peut être appelé sans argument (`isAdmin()`) ou avec
  // un profil (`isAdmin(profilAcces)`) pour préserver les appels existants.
  const isAdmin = useCallback(
    (profile) => {
      // Priorité au profil passé en argument (AdminRoute appelle isAdmin(profilAcces)).
      if (profile && typeof profile === 'object') {
        if (isProfileAdmin(profile)) return true;
        if (profile.role === 'agency_admin' || profile.role === 'superadmin') return true;
      }
      // Rôle serveur exposé par /api/auth/me.
      if (user?.role === 'superadmin' || user?.role === 'agency_admin') return true;
      // Rôle effectif dans l'agence courante (Propriétaire_Agence).
      if (currentRole === 'proprietaire') return true;
      // Mode démo local.
      if (user?.isDemo) return true;
      // Rétro-compat : profilAcces du contexte (role mappé en 'admin' par loadProfile).
      if (isProfileAdmin(profilAcces)) return true;
      return false;
    },
    [user, currentRole, profilAcces],
  );

  // ==========================================================================
  // RETURN
  // ==========================================================================
  return {
    // Fonctions auth
    signUp,
    signIn,
    signInWithGoogle,
    logOut,
    loginAsDemo,
    loadProfile,
    submitPaymentProof,
    switchAgency,
    createAgency,
    // Permissions
    hasPermission,
    isAdmin,
  };
}
