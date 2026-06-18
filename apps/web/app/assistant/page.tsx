'use client';

import { useState } from 'react';
import { api } from '../../lib/api';

export default function AssistantPage() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setAnswer(null);
    try {
      const res = await api.assistantAsk(question);
      setAnswer(res.answer);
    } catch (err) {
      setAnswer(`Erreur : ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section style={{ maxWidth: 600 }}>
      <h1>Assistant</h1>
      <form onSubmit={handleAsk}>
        <input
          className="opb-input"
          placeholder="Ex. : Combien ai-je vendu aujourd'hui ?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button className="opb-btn" type="submit" disabled={loading || !question.trim()}>
          {loading ? 'Réflexion…' : 'Demander'}
        </button>
      </form>
      {answer && (
        <div className="opb-card" style={{ marginTop: 16 }}>
          {answer}
        </div>
      )}
    </section>
  );
}
