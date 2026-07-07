'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, formatMoney, getToken } from '../../lib/api';

interface Product {
  id: string;
  name: string;
  sellingPriceMinor: number;
  currency: string;
}

export default function ProductsPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    try {
      setError(null);
      setProducts(await api.products());
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403) {
        router.replace('/login');
        return;
      }
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    load();
  }, [router]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !price || parseFloat(price) <= 0) {
      setError('Veuillez saisir un nom et un prix valides.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await api.createProduct({
        name: name.trim(),
        sellingPriceMinor: Math.round(parseFloat(price) * 100),
        currency: 'USD',
      });
      setName('');
      setPrice('');
      await load();
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403) {
        router.replace('/login');
        return;
      }
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <h1>Produits</h1>
      <form onSubmit={handleCreate} style={{ maxWidth: 360 }}>
        <input
          className="opb-input"
          placeholder="Nom du produit"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          className="opb-input"
          placeholder="Prix de vente (USD)"
          type="number"
          min={0}
          step="0.01"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          required
        />
        <button className="opb-btn" type="submit" disabled={loading}>
          {loading ? 'Ajout…' : 'Ajouter le produit'}
        </button>
      </form>

      {error && <p className="opb-error">{error}</p>}

      <ul className="opb-list" style={{ marginTop: 24 }}>
        {products.length === 0 && !error && <li>Aucun produit pour l’instant.</li>}
        {products.map((p) => (
          <li key={p.id}>
            <span>{p.name}</span>
            <strong>{formatMoney(p.sellingPriceMinor, p.currency)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
