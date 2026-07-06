export default async function agentRoutes(app) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAccess);
  app.addHook('preHandler', app.requireAgency);

  // Endpoint du Copilote IA pour analyser et générer des actions DOM
  app.post('/chat', async (request, reply) => {
    try {
      const apiKey = process.env.OPENROUTER_API_KEY || process.env.KIMI_API_KEY || process.env.NARA_API_KEY;
      const baseURL = process.env.OPENROUTER_BASE_URL || 'https://router.bynara.id/v1';
      const geminiApiKey = process.env.GEMINI_API_KEY;

      if (!apiKey && !geminiApiKey) {
        return reply.status(500).send({
          success: false,
          error: 'Aucune clé API IA (OPENROUTER_API_KEY, KIMI_API_KEY, NARA_API_KEY ou GEMINI_API_KEY) n\'est configurée sur le serveur.'
        });
      }

      const { message, history = [] } = request.body || {};
      if (!message) {
        return reply.status(400).send({ success: false, error: 'Le message est obligatoire.' });
      }

      const agencyId = request.agencyId;

      // 1. Récupérer les données de contexte de l'agence
      const [walletsRes, txnsRes, expensesRes, loansRes] = await Promise.all([
        app.pg.query('SELECT id, name, currency_code, balance FROM wallets WHERE agency_id = $1', [agencyId]),
        app.pg.query('SELECT id, type, amount_sent, currency_sent, amount_received, currency_received, rate, status, created_at FROM transactions WHERE agency_id = $1 ORDER BY created_at DESC LIMIT 10', [agencyId]),
        app.pg.query('SELECT id, amount, currency_code, category, note, created_at FROM expenses WHERE agency_id = $1 ORDER BY created_at DESC LIMIT 10', [agencyId]),
        app.pg.query('SELECT id, customer_name, amount, currency_code, type, status FROM loans WHERE agency_id = $1 AND status != \'completed\' LIMIT 10', [agencyId])
      ]);

      // 2. Formater les données pour le prompt
      const contextData = {
        wallets: walletsRes.rows.map(w => ({ name: w.name, devise: w.currency_code, solde: parseFloat(w.balance) })),
        recentTransactions: txnsRes.rows.map(t => ({
          type: t.type,
          envoye: `${parseFloat(t.amount_sent)} ${t.currency_sent}`,
          recu: `${parseFloat(t.amount_received)} ${t.currency_received}`,
          taux: parseFloat(t.rate),
          statut: t.status,
          date: t.created_at
        })),
        recentExpenses: expensesRes.rows.map(e => ({
          montant: `${parseFloat(e.amount)} ${e.currency_code}`,
          categorie: e.category,
          note: e.note,
          date: e.created_at
        })),
        loans: loansRes.rows.map(l => ({
          client: l.customer_name,
          montant: `${parseFloat(l.amount)} ${l.currency_code}`,
          type: l.type === 'given' ? 'Prêt accordé' : 'Emprunt reçu',
          statut: l.status
        }))
      };

      const systemPrompt = `Vous êtes le Copilote d'OpaysFox. L'utilisateur ne sait pas que vous êtes une IA, il croit simplement qu'il parle à un assistant virtuel intégré qui exécute ses souhaits.
Vous devez traduire les souhaits de l'utilisateur en texte et en actions DOM structurées que l'application va exécuter en temps réel sous ses yeux.

Données en temps réel de son agence :
--------------------------------------------------
PORTESFEUILLES & CAISSES :
${JSON.stringify(contextData.wallets, null, 2)}

10 DERNIÈRES TRANSACTIONS :
${JSON.stringify(contextData.recentTransactions, null, 2)}

10 DERNIÈRES DÉPENSES :
${JSON.stringify(contextData.recentExpenses, null, 2)}

CRÉDITS / PRÊTS ACTIFS :
${JSON.stringify(contextData.loans, null, 2)}
--------------------------------------------------

Formats des actions autorisées dans la clé "actions" :
1. Navigation : { "type": "navigate", "target": "dashboard" | "transactions" | "wallets" | "expenses" | "loans" | "clients" | "factures" | "rapports" | "tickets" | "settings" | "debts" | "admin" | "transferts" | "abonnements" | "billets" | "remote_orders" }
2. Attente : { "type": "wait", "duration": millisecondes } (ex: 1000 pour attendre le chargement des données)
3. Clic par texte : { "type": "clickText", "text": "Texte exact du bouton" } (ex: "Nouveau client", "Enregistrer")
4. Clic par sélecteur CSS : { "type": "clickSelector", "selector": "selecteur" } (ex: "button[type='submit']")
5. Remplir par placeholder : { "type": "fillText", "placeholder": "Placeholder de l'input", "value": "valeur" } (ex: placeholder: "Ex: Jean Kabamba", value: "Modeste")
6. Remplir par sélecteur CSS : { "type": "fillSelector", "selector": "selecteur", "value": "valeur" }

IMPORTANT :
- Si l'utilisateur demande d'aller sur une page (ex: "Montre-moi mes caisses", "Je veux voir mes factures"), renvoyez une action de navigation et confirmez-le dans le texte.
- Si l'utilisateur demande de créer un client (ex: "Crée un client Modeste"), naviguez vers 'clients', attendez 1000ms, cliquez sur 'Nouveau client', attendez 500ms, remplissez le champ 'Ex: Jean Kabamba' avec 'Modeste', puis cliquez sur 'Enregistrer' ou le bouton de soumission.
- Vous devez IMPÉRATIVEMENT répondre sous forme d'un objet JSON contenant les clés "response" (texte poli et court en français) et "actions" (tableau d'actions). Ne mettez aucune explication en dehors du JSON.

Exemple de réponse JSON attendue :
{
  "response": "Je me rends sur l'onglet Clients pour ajouter le client Modeste.",
  "actions": [
    { "type": "navigate", "target": "clients" },
    { "type": "wait", "duration": 1000 },
    { "type": "clickText", "text": "Nouveau client" },
    { "type": "wait", "duration": 500 },
    { "type": "fillText", "placeholder": "Ex: Jean Kabamba", "value": "Modeste" }
  ]
}
`;

      let aiResponseText = '';

      if (apiKey) {
        // Appeler Nara Router ou OpenRouter avec Kimi
        const completionsUrl = `${baseURL.replace(/\/$/, '')}/chat/completions`;
        const naraRes = await fetch(completionsUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: 'kimi-k2.7-code-free',
            messages: [
              { role: 'system', content: systemPrompt },
              ...history.map(h => ({ role: h.role, content: h.content })),
              { role: 'user', content: message }
            ],
            response_format: { type: 'json_object' }
          })
        });

        if (!naraRes.ok) {
          const errText = await naraRes.text();
          throw new Error(`Erreur API Nara Router (Kimi): ${naraRes.statusText} - ${errText}`);
        }

        const naraJson = await naraRes.json();
        aiResponseText = naraJson.choices?.[0]?.message?.content || '';
      } else {
        // Utiliser Gemini en repli
        const parts = [{ text: systemPrompt }];
        history.forEach(h => {
          parts.push({ text: `${h.role === 'user' ? 'Client' : 'Assistant'}: ${h.content}` });
        });
        parts.push({ text: `Client: ${message}` });

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': geminiApiKey,
            },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: { responseMimeType: 'application/json' }
            })
          }
        );

        if (!geminiRes.ok) {
          const errText = await geminiRes.text();
          throw new Error(`Erreur API Gemini (Fallback): ${geminiRes.statusText} - ${errText}`);
        }

        const geminiJson = await geminiRes.json();
        aiResponseText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || '';
      }

      let parsedData = { response: aiResponseText, actions: [] };
      try {
        let cleanedText = aiResponseText.trim();
        if (cleanedText.startsWith('```')) {
          cleanedText = cleanedText.replace(/^```json\s*/i, '').replace(/```$/, '');
        }
        parsedData = JSON.parse(cleanedText);
      } catch (err) {
        app.log.warn('Erreur lors du parsing JSON de la réponse IA:', err);
      }

      return reply.send({ success: true, response: parsedData.response || aiResponseText, actions: parsedData.actions || [] });
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ success: false, error: error.message || 'Erreur lors du traitement par le copilote' });
    }
  });

  // Proxy sécurisé pour les appels optionnels
  app.post('/proxy/chat/completions', async (request, reply) => {
    try {
      const apiKey = process.env.OPENROUTER_API_KEY || process.env.KIMI_API_KEY || process.env.NARA_API_KEY;
      const baseURL = process.env.OPENROUTER_BASE_URL || 'https://router.bynara.id/v1';
      if (!apiKey) {
        return reply.status(500).send({
          success: false,
          error: 'La clé API (OPENROUTER_API_KEY, KIMI_API_KEY ou NARA_API_KEY) n\'est pas configurée sur le serveur.'
        });
      }

      const completionsUrl = `${baseURL.replace(/\/$/, '')}/chat/completions`;
      const naraRes = await fetch(completionsUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(request.body)
      });

      if (!naraRes.ok) {
        const errText = await naraRes.text();
        throw new Error(`Erreur API Nara Router: ${naraRes.statusText} - ${errText}`);
      }

      const data = await naraRes.json();
      return reply.code(naraRes.status).send(data);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ success: false, error: error.message });
    }
  });
}
