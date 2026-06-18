'use client';

import { useEffect, useState } from 'react';
import { api, formatMoney } from '../../lib/api';

interface Product {
  id: string;
  name: string;
  sellingPriceMinor: number;
  currency: string;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setProducts(await api.products());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createProduct({
        name,
        sellingPriceMinor: Math.round(parseFloat(price || '0') * 100),
        currency: 'USD',
      });
      setName('');
      setPrice('');
      await load();
    } catch (e) {
      setError((e as Error).message);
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
        />
        <input
          className="opb-input"
          placeholder="Prix de vente (USD)"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        <button className="opb-btn" type="submit">
          Ajouter le produit
        </button>
      </form>

      {error && <p className="opb-error">{error}</p>}

      <ul className="opb-list" style={{ marginTop: 24 }}>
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
