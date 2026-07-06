export default async function agentRoutes(app) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAccess);
  app.addHook('preHandler', app.requireAgency);

  // Endpoint standard pour le chatbot interne
  app.post('/chat', async (request, reply) => {
    try {
      const apiKey = process.env.KIMI_API_KEY || process.env.NARA_API_KEY;
      const geminiApiKey = process.env.GEMINI_API_KEY;

      if (!apiKey && !geminiApiKey) {
        return reply.status(500).send({
          success: false,
          error: 'Aucune clé API IA (KIMI_API_KEY, NARA_API_KEY ou GEMINI_API_KEY) n\'est configurée sur le serveur.'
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

      const systemPrompt = `Vous êtes OpaysFox AI, un assistant financier virtuel intelligent intégré à la plateforme SaaS Forex de l'agence.
Vous aidez l'utilisateur connecté à gérer son agence et sa trésorerie.
Voici les données financières en temps réel de son agence :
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

Règles de comportement :
1. Répondez de manière concise, précise et professionnelle en français.
2. Fiez-vous UNIQUEMENT aux données ci-dessus pour les calculs de solde, transactions ou dépenses de l'agence.
3. Si l'utilisateur vous demande de faire un calcul complexe, faites-le soigneusement étape par étape.
4. Si l'utilisateur pose une question générale sur le Forex ou sur l'application, répondez-y poliment.
`;

      let aiResponseText = '';

      if (apiKey) {
        // Appeler Nara Router avec Kimi
        const naraRes = await fetch('https://router.bynara.id/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: 'kimi-k2.7-code-free',
            messages: [
              { role: 'system', content: systemPrompt },
              ...history.map(h => ({ role: h.role, content: h.content })),
              { role: 'user', content: message }
            ]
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
              contents: [{ parts }]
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

      return reply.send({ success: true, response: aiResponseText });
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ success: false, error: error.message || 'Erreur lors du traitement par l\'agent IA' });
    }
  });

  // Proxy sécurisé pour Alibaba Page-Agent (OpenAI compatible)
  app.post('/proxy/chat/completions', async (request, reply) => {
    try {
      const apiKey = process.env.KIMI_API_KEY || process.env.NARA_API_KEY;
      if (!apiKey) {
        return reply.status(500).send({
          success: false,
          error: 'La clé API (KIMI_API_KEY ou NARA_API_KEY) n\'est pas configurée sur le serveur.'
        });
      }

      // Transférer la requête à Nara Router
      const naraRes = await fetch('https://router.bynara.id/v1/chat/completions', {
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
