'use client';

import { useEffect, useState } from 'react';
import {
  formatMoney,
  publicGetLink,
  publicSubmitOrder,
  type PublicLink,
} from '../../../lib/api';

export default function PublicOrderPage({ params }: { params: { linkId: string } }) {
  const { linkId } = params;
  const [link, setLink] = useState<PublicLink | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [touched, setTouched] = useState({
    customerName: false,
    customerPhone: false,
    address: false,
    quantity: false,
  });

  useEffect(() => {
    publicGetLink(linkId)
      .then(setLink)
      .catch((e) => {
        setError(e.message);
        setLink(null);
      });
  }, [linkId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTouched({ customerName: true, customerPhone: true, address: true, quantity: true });
    if (!customerName.trim() || !customerPhone.trim() || !address.trim() || quantity < 1) {
      setError('Veuillez remplir tous les champs requis.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await publicSubmitOrder(linkId, { customerName: customerName.trim(), customerPhone: customerPhone.trim(), address: address.trim(), quantity });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (error && !link) {
    return <p className="opb-error">Ce lien de commande est invalide ou expiré.</p>;
  }
  if (!link) {
    return <p>Chargement…</p>;
  }

  if (done) {
    return (
      <section style={{ maxWidth: 420, margin: '0 auto' }}>
        <div className="opb-card">
          <h2>Merci {customerName} !</h2>
          <p>
            Votre commande de {quantity} × {link.productName} a bien été transmise à{' '}
            {link.businessName}. Vous serez contacté(e) au {customerPhone}.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section style={{ maxWidth: 420, margin: '0 auto' }}>
      <div className="opb-card" style={{ marginBottom: 16 }}>
        <h3>{link.businessName}</h3>
        <h2 style={{ margin: '4px 0' }}>{link.productName}</h2>
        <div className="opb-kpi">{formatMoney(link.unitPriceMinor, link.currency)}</div>
      </div>

      <form onSubmit={handleSubmit}>
        <input
          className="opb-input"
          placeholder="Votre nom"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          required
        />
        <input
          className="opb-input"
          placeholder="Téléphone (+243…)"
          value={customerPhone}
          onChange={(e) => setCustomerPhone(e.target.value)}
          required
        />
        <input
          className="opb-input"
          placeholder="Adresse de livraison"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
        <input
          className="opb-input"
          type="number"
          min={1}
          placeholder="Quantité"
          value={quantity}
          onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
          required
        />
        <button className="opb-btn" type="submit" disabled={submitting}>
          {submitting ? 'Envoi…' : 'Commander'}
        </button>
      </form>
      {error && <p className="opb-error">{error}</p>}
    </section>
  );
}
