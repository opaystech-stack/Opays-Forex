'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken } from '../../lib/api';

interface Customer {
  id: string;
  name: string;
  phone: string;
  note?: string;
}

export default function CustomersPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) { router.replace('/login'); return; }
    api.customers().then(setCustomers).catch(() => {}).finally(() => setLoading(false));
  }, [router]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-opb-primary">Clients</h1>
        <button className="px-4 py-2 rounded-lg bg-opb-accent text-white font-medium text-sm hover:opacity-90 transition-opacity">
          + Nouveau client
        </button>
      </div>
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 divide-y divide-gray-50">
        {loading && <div className="p-8 text-center text-gray-400">Chargement…</div>}
        {!loading && customers.length === 0 && <div className="p-8 text-center text-gray-400">Aucun client enregistré.</div>}
        {customers.map((c) => (
          <div key={c.id} className="flex items-center gap-4 p-4 hover:bg-gray-50">
            <div className="w-10 h-10 rounded-full bg-opb-accent/10 flex items-center justify-center text-sm font-bold text-opb-accent">
              {c.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1">
              <p className="font-medium text-opb-primary">{c.name}</p>
              <p className="text-sm text-gray-400">{c.phone}</p>
            </div>
            {c.note && <p className="text-xs text-gray-400 max-w-48 truncate">{c.note}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}