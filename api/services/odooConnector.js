/**
 * Service Connecteur Odoo ERP JSON-RPC pour OpaysFox.
 * Mappe les portefeuilles/caisses en journaux de trésorerie (account.journal)
 * et génère des pièces comptables en partie double (account.move).
 */

/**
 * Exécute un appel JSON-RPC bas niveau vers l'API d'Odoo.
 */
export async function callOdooJsonRpc(url, service, method, args = [], kwargs = {}) {
  const cleanUrl = url.replace(/\/+$/, '') + '/jsonrpc';
  const payload = {
    jsonrpc: '2.0',
    method: 'call',
    params: {
      service,
      method,
      args,
      kwargs,
    },
    id: Math.floor(Math.random() * 1000000),
  };

  const response = await fetch(cleanUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'OpaysFox-Odoo-Connector/1.0',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000), // 15 secondes
  });

  if (!response.ok) {
    throw new Error(`Erreur réseau Odoo HTTP ${response.status} : ${response.statusText}`);
  }

  const json = await response.json();
  if (json.error) {
    const detail = json.error.data?.message || json.error.message || JSON.stringify(json.error);
    throw new Error(`Erreur API Odoo : ${detail}`);
  }

  return json.result;
}

/**
 * Authentifie les identifiants auprès d'Odoo et retourne le UID utilisateur.
 */
export async function authenticateOdoo(config) {
  const { odooUrl, odooDb, username, apiKey } = config;
  if (!odooUrl || !odooDb || !username || !apiKey) {
    throw new Error('Paramètres de connexion Odoo incomplets (URL, Base, Utilisateur, Clé API)');
  }

  const uid = await callOdooJsonRpc(odooUrl, 'common', 'authenticate', [
    odooDb,
    username,
    apiKey,
    {},
  ]);

  if (!uid || typeof uid !== 'number') {
    throw new Error('Échec d\'authentification Odoo : identifiants ou clé API invalides');
  }

  // Obtenir la version d'Odoo
  let version = 'Inconnue';
  try {
    const versionInfo = await callOdooJsonRpc(odooUrl, 'common', 'version', []);
    version = versionInfo?.server_version || '16+';
  } catch {
    // Ignore version lookup failure
  }

  return { uid, version };
}

/**
 * Trouve ou crée un journal de trésorerie (account.journal) dans Odoo pour un wallet OpaysFox.
 */
export async function findOrCreateJournalForWallet(config, uid, wallet) {
  const { odooUrl, odooDb, apiKey } = config;
  const journalCode = (wallet.currency_code + (wallet.id.slice(0, 2))).toUpperCase().slice(0, 5);
  const journalName = `Opays ${wallet.name || wallet.currency_code} (${wallet.currency_code})`;

  // 1. Chercher si un journal existe déjà par code ou nom
  const existing = await callOdooJsonRpc(
    odooUrl,
    'object',
    'execute_kw',
    [
      odooDb,
      uid,
      apiKey,
      'account.journal',
      'search_read',
      [[['code', '=', journalCode]]],
      { fields: ['id', 'name', 'code', 'default_account_id', 'currency_id'], limit: 1 },
    ]
  );

  if (existing && existing.length > 0) {
    const j = existing[0];
    const defaultAccountId = Array.isArray(j.default_account_id) ? j.default_account_id[0] : j.default_account_id;
    return {
      journalId: j.id,
      defaultAccountId: defaultAccountId || null,
      code: j.code,
      name: j.name,
    };
  }

  // 2. Si non trouvé, chercher la devise dans Odoo
  let currencyId = false;
  if (wallet.currency_code && wallet.currency_code !== 'USD') {
    const curSearch = await callOdooJsonRpc(
      odooUrl,
      'object',
      'execute_kw',
      [
        odooDb,
        uid,
        apiKey,
        'res.currency',
        'search_read',
        [[['name', '=', wallet.currency_code]]],
        { fields: ['id'], limit: 1 },
      ]
    );
    if (curSearch && curSearch.length > 0) {
      currencyId = curSearch[0].id;
    }
  }

  // 3. Créer le journal de trésorerie (type cash ou bank)
  const isBank = (wallet.type || '').toLowerCase().includes('mobile') || (wallet.type || '').toLowerCase().includes('bank');
  const journalType = isBank ? 'bank' : 'cash';

  const newJournalId = await callOdooJsonRpc(
    odooUrl,
    'object',
    'execute_kw',
    [
      odooDb,
      uid,
      apiKey,
      'account.journal',
      'create',
      [
        {
          name: journalName,
          code: journalCode,
          type: journalType,
          currency_id: currencyId || false,
        },
      ],
    ]
  );

  // Lire le compte par défaut associé au journal créé
  const created = await callOdooJsonRpc(
    odooUrl,
    'object',
    'execute_kw',
    [
      odooDb,
      uid,
      apiKey,
      'account.journal',
      'read',
      [[newJournalId]],
      { fields: ['id', 'name', 'code', 'default_account_id'] },
    ]
  );

  const jCreated = created?.[0] || {};
  const defaultAccountId = Array.isArray(jCreated.default_account_id)
    ? jCreated.default_account_id[0]
    : jCreated.default_account_id;

  return {
    journalId: newJournalId,
    defaultAccountId: defaultAccountId || null,
    code: journalCode,
    name: journalName,
  };
}

/**
 * Synchronise l'ensemble des caisses / wallets de l'agence vers Odoo.
 */
export async function syncAllAgencyWallets(pool, agencyId, config) {
  const { uid } = await authenticateOdoo(config);

  const { rows: wallets } = await pool.query(
    'SELECT id, name, currency_code, type, odoo_journal_id FROM wallets WHERE agency_id = $1',
    [agencyId]
  );

  const results = [];
  for (const wallet of wallets) {
    try {
      const journalInfo = await findOrCreateJournalForWallet(config, uid, wallet);
      
      await pool.query(
        `UPDATE wallets
           SET odoo_journal_id = $2,
               odoo_account_id = $3,
               updated_at = NOW()
         WHERE id = $1`,
        [wallet.id, journalInfo.journalId, journalInfo.defaultAccountId]
      );

      results.push({
        walletId: wallet.id,
        walletName: wallet.name || wallet.currency_code,
        odooJournalId: journalInfo.journalId,
        odooCode: journalInfo.code,
        status: 'synced',
      });
    } catch (err) {
      results.push({
        walletId: wallet.id,
        walletName: wallet.name || wallet.currency_code,
        status: 'error',
        error: err.message,
      });
    }
  }

  // Mettre à jour la date de dernière synchronisation
  await pool.query(
    `UPDATE agency_odoo_configs
       SET last_sync_at = NOW(),
           last_status = 'success',
           last_error = NULL
     WHERE agency_id = $1`,
    [agencyId]
  ).catch(() => {});

  return results;
}

/**
 * Génère une pièce comptable en partie double (account.move) dans Odoo pour une transaction OpaysFox.
 */
export async function postTransactionToOdoo(pool, agencyId, transaction, config) {
  const { uid } = await authenticateOdoo(config);
  const { odooUrl, odooDb, apiKey, auto_post_moves } = config;

  // Récupérer les portefeuilles source et destination
  const { rows: wallets } = await pool.query(
    `SELECT id, name, currency_code, odoo_journal_id, odoo_account_id
     FROM wallets
     WHERE agency_id = $1 AND id IN ($2, $3)`,
    [agencyId, transaction.source_wallet_id || transaction.sourceWalletId, transaction.dest_wallet_id || transaction.destWalletId]
  );

  const sourceWallet = wallets.find((w) => w.id === (transaction.source_wallet_id || transaction.sourceWalletId));
  const destWallet = wallets.find((w) => w.id === (transaction.dest_wallet_id || transaction.destWalletId));

  if (!sourceWallet?.odoo_journal_id || !destWallet?.odoo_journal_id) {
    // Synchroniser automatiquement les journaux si manquant
    await syncAllAgencyWallets(pool, agencyId, config);
  }

  // Récupérer le compte de contrepartie / gain de change
  const gainLossAccountCode = config.default_gain_loss_account_code || '756000';
  let gainLossAccountId = false;

  const gainLossSearch = await callOdooJsonRpc(
    odooUrl,
    'object',
    'execute_kw',
    [
      odooDb,
      uid,
      apiKey,
      'account.account',
      'search_read',
      [[['code', '=like', `${gainLossAccountCode}%`]]],
      { fields: ['id', 'name', 'code'], limit: 1 },
    ]
  );

  if (gainLossSearch && gainLossSearch.length > 0) {
    gainLossAccountId = gainLossSearch[0].id;
  }

  const sourceAmount = parseFloat(transaction.source_amount || transaction.sourceAmount || 0);
  const destAmount = parseFloat(transaction.dest_amount || transaction.destAmount || 0);
  const profitUsd = parseFloat(transaction.profit_usd || transaction.profitUsd || 0);
  const txnRef = `OpaysFox TXN #${(transaction.id || '').slice(0, 8)}`;

  // Construction des lignes de pièce comptable en partie double (Débit = Crédit)
  const lineCommands = [];

  // Ligne 1 : Débit caisse d'encaissement (devises versées par le client)
  if (sourceWallet?.odoo_account_id) {
    lineCommands.push([
      0,
      0,
      {
        name: `${txnRef} - Entrée ${sourceWallet.currency_code}`,
        account_id: sourceWallet.odoo_account_id,
        debit: sourceAmount,
        credit: 0,
      },
    ]);
  }

  // Ligne 2 : Crédit caisse de décaissement (devises remises au client)
  if (destWallet?.odoo_account_id) {
    lineCommands.push([
      0,
      0,
      {
        name: `${txnRef} - Sortie ${destWallet.currency_code}`,
        account_id: destWallet.odoo_account_id,
        debit: 0,
        credit: destAmount,
      },
    ]);
  }

  // Ligne 3 : Ligne d'ajustement / marge de change si applicable
  if (profitUsd > 0 && gainLossAccountId) {
    lineCommands.push([
      0,
      0,
      {
        name: `${txnRef} - Marge de change nette`,
        account_id: gainLossAccountId,
        debit: 0,
        credit: profitUsd,
      },
    ]);
  }

  // Création de la pièce comptable account.move dans Odoo
  const moveId = await callOdooJsonRpc(
    odooUrl,
    'object',
    'execute_kw',
    [
      odooDb,
      uid,
      apiKey,
      'account.move',
      'create',
      [
        {
          ref: txnRef,
          journal_id: sourceWallet?.odoo_journal_id,
          move_type: 'entry',
          date: new Date().toISOString().slice(0, 10),
          line_ids: lineCommands,
        },
      ],
    ]
  );

  // Validation immédiate si auto_post_moves est activé
  if (auto_post_moves) {
    try {
      await callOdooJsonRpc(
        odooUrl,
        'object',
        'execute_kw',
        [odooDb, uid, apiKey, 'account.move', 'action_post', [[moveId]]]
      );
    } catch {
      // Si la validation échoue, la pièce reste en statut brouillon (draft)
    }
  }

  // Mettre à jour l'enregistrement dans la base OpaysFox
  if (transaction.id) {
    await pool.query(
      `UPDATE transactions
         SET odoo_move_id = $2,
             odoo_synced_at = NOW()
       WHERE id = $1`,
      [transaction.id, moveId]
    ).catch(() => {});
  }

  return {
    success: true,
    moveId,
    ref: txnRef,
  };
}
