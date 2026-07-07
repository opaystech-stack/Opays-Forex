'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken } from '../../lib/api';

export default function AssistantPage() {
  const router = useRouter();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
    }
  }, [router]);

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    setLoading(true);
    setAnswer(null);
    try {
      const res = await api.assistantAsk(question.trim());
      setAnswer(res.answer);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        router.replace('/login');
        return;
      }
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
