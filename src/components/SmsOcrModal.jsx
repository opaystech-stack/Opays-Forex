import { useState } from 'react';
import { X, Smartphone, Camera, FileText, CheckCircle2, AlertCircle, RefreshCw, ArrowRight, ShieldCheck, Copy } from 'lucide-react';
import { useT } from '../i18n';

const DEMO_SMS_SAMPLES = [
  {
    provider: 'MTN Mobile Money (UGX)',
    text: 'Yello! You have received 250,000 UGX from KABONGO JEAN (256772123456). Financial Transaction Id: 98127391823. Your new balance is 1,850,000 UGX.',
  },
  {
    provider: 'Airtel Money (USD)',
    text: 'Trans ID: MP260814.1120.A00123. You have received USD 150 from MBUYI GRACE 243970123456 on 14/08/2026 11:20:15. New balance: USD 620.',
  },
  {
    provider: 'M-Pesa (KES)',
    text: 'QA8291029 Confirmed. You have received Ksh 18,500 from OMONDI BRIAN 254712345678 on 14/8/26 at 11:25 AM. New M-PESA balance is Ksh 54,200.',
  },
  {
    provider: 'Orange Money (FCFA)',
    text: 'Paiement recu de 75000 FCFA de KOUAME KOFFI. ID: OM9283019283. Nouveau solde: 320000 FCFA.',
  },
];

export default function SmsOcrModal({ isOpen, onClose, onDraftCreated }) {
  const t = useT();

  const [activeTab, setActiveTab] = useState('text'); // 'text' | 'image'
  const [smsText, setSmsText] = useState('');
  const [base64Image, setBase64Image] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [parsedResult, setParsedResult] = useState(null);
  const [error, setError] = useState(null);
  const [successDraft, setSuccessDraft] = useState(null);

  if (!isOpen) return null;

  const handleParseText = async (textToParse = smsText) => {
    if (!textToParse.trim()) {
      setError('Veuillez saisir ou coller un texte de SMS');
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setParsedResult(null);

    try {
      const res = await fetch('/api/sms-ocr/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          smsText: textToParse,
          autoSaveDraft: false,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setParsedResult(data.parsed);
      } else {
        setError(data.error || 'Impossible d\'analyser ce SMS');
      }
    } catch (err) {
      setError(err.message || 'Erreur réseau lors de l\'analyse');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = reader.result.split(',')[1];
      setBase64Image(base64);
      setImagePreview(reader.result);
      setIsAnalyzing(true);
      setError(null);
      setParsedResult(null);

      try {
        const res = await fetch('/api/sms-ocr/scan-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            base64Data: base64,
            mimeType: file.type || 'image/jpeg',
          }),
        });

        const data = await res.json();
        if (res.ok && data.success) {
          setParsedResult(data.parsed);
          setSmsText(data.extractedText || '');
        } else {
          setError(data.error || 'Échec de l\'analyse OCR de l\'image');
        }
      } catch (err) {
        setError(err.message || 'Erreur lors du traitement OCR');
      } finally {
        setIsAnalyzing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAsDraft = async () => {
    if (!smsText.trim() && !parsedResult) return;

    setIsAnalyzing(true);
    setError(null);

    try {
      const res = await fetch('/api/sms-ocr/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          smsText: smsText || parsedResult?.rawText,
          autoSaveDraft: true,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessDraft({
          id: data.draftId,
          amount: data.parsed?.amount,
          currency: data.parsed?.currency,
        });
        if (onDraftCreated) onDraftCreated(data.draftId);
      } else {
        setError(data.error || 'Erreur lors de l\'enregistrement en brouillon');
      }
    } catch (err) {
      setError(err.message || 'Erreur réseau');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApplySample = (sampleText) => {
    setSmsText(sampleText);
    handleParseText(sampleText);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '20px',
          maxWidth: '680px',
          width: '100%',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          padding: '24px',
          position: 'relative',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', borderBottom: '1px solid #E2E8F0', pb: '16px', paddingBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: '#EEF2FF', color: '#4F46E5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Smartphone size={22} />
            </div>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#0F172A', margin: 0 }}>
                Parseur OCR et SMS Mobile Money
              </h3>
              <p style={{ fontSize: '12px', color: '#64748B', margin: '2px 0 0 0' }}>
                Extraction automatique MTN, Airtel, M-Pesa, Orange et Wave
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer', padding: '6px' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Invariant de Sécurité Rappelé */}
        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '12px 16px', marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <ShieldCheck size={18} color="#4F46E5" />
          <span style={{ fontSize: '12px', color: '#334155', fontWeight: '600' }}>
            Sécurité garantie : toute transaction extraite est enregistrée au statut <strong>Brouillon (Draft)</strong> et exige une validation manuelle du caissier.
          </span>
        </div>

        {/* Onglets de saisie */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
          <button
            type="button"
            onClick={() => setActiveTab('text')}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: '10px',
              border: '1px solid',
              borderColor: activeTab === 'text' ? '#4F46E5' : '#E2E8F0',
              background: activeTab === 'text' ? '#EEF2FF' : '#FFFFFF',
              color: activeTab === 'text' ? '#4F46E5' : '#475569',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <FileText size={16} />
            <span>Coller un SMS</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('image')}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: '10px',
              border: '1px solid',
              borderColor: activeTab === 'image' ? '#4F46E5' : '#E2E8F0',
              background: activeTab === 'image' ? '#EEF2FF' : '#FFFFFF',
              color: activeTab === 'image' ? '#4F46E5' : '#475569',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <Camera size={16} />
            <span>Capture d'écran / Photo</span>
          </button>
        </div>

        {/* Contenu Onglet 1 : Texte SMS */}
        {activeTab === 'text' && (
          <div>
            <textarea
              rows={4}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder="Collez ici le SMS reçu de l'opérateur telecom (ex: Yello! You have received 150,000 UGX from...)"
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: '12px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                color: '#0F172A',
                boxSizing: 'border-box',
                resize: 'vertical',
                fontFamily: 'inherit',
              }}
            />

            {/* Exemples rapides en 1 clic */}
            <div style={{ marginTop: '10px', marginBottom: '16px' }}>
              <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748B', display: 'block', marginBottom: '6px' }}>
                Exemples rapides de tests télécoms :
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {DEMO_SMS_SAMPLES.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleApplySample(s.text)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '6px',
                      background: '#F1F5F9',
                      border: '1px solid #CBD5E1',
                      fontSize: '11px',
                      fontWeight: '600',
                      color: '#334155',
                      cursor: 'pointer',
                    }}
                  >
                    {s.provider}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleParseText()}
              disabled={isAnalyzing || !smsText.trim()}
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: '10px',
                border: 'none',
                background: '#4F46E5',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: '700',
                cursor: isAnalyzing || !smsText.trim() ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
              }}
            >
              {isAnalyzing ? <RefreshCw size={15} className="animate-spin" /> : <ArrowRight size={15} />}
              <span>{isAnalyzing ? 'Extraction en cours...' : 'Extraire les Données Financières'}</span>
            </button>
          </div>
        )}

        {/* Contenu Onglet 2 : Scan Image / Photo */}
        {activeTab === 'image' && (
          <div>
            <label
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '30px 20px',
                border: '2px dashed #CBD5E1',
                borderRadius: '14px',
                background: '#F8FAFC',
                cursor: 'pointer',
                marginBottom: '16px',
                textAlign: 'center',
              }}
            >
              <Camera size={32} color="#64748B" style={{ marginBottom: '8px' }} />
              <span style={{ fontSize: '13px', fontWeight: '700', color: '#0F172A' }}>
                Cliquez ou déposez une capture d'écran Mobile Money
              </span>
              <span style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                Format JPEG, PNG ou capture smartphone
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                style={{ display: 'none' }}
              />
            </label>

            {imagePreview && (
              <div style={{ marginBottom: '16px', textAlign: 'center' }}>
                <img
                  src={imagePreview}
                  alt="Aperçu OCR"
                  style={{ maxHeight: '180px', borderRadius: '10px', border: '1px solid #E2E8F0', margin: '0 auto' }}
                />
              </div>
            )}
          </div>
        )}

        {/* Message d'erreur */}
        {error && (
          <div style={{ marginTop: '14px', padding: '10px 14px', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* Données Extraites / Prévisualisation */}
        {parsedResult && (
          <div style={{ marginTop: '20px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <span style={{ fontSize: '13px', fontWeight: '800', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={16} color="#059669" />
                Données Extraites avec Succès
              </span>
              <span style={{ padding: '3px 8px', borderRadius: '6px', background: '#EEF2FF', color: '#4F46E5', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase' }}>
                Opérateur : {parsedResult.provider}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px', marginBottom: '16px' }}>
              <div style={{ background: '#FFFFFF', padding: '10px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                <span style={{ fontSize: '11px', color: '#64748B', display: 'block' }}>Montant Reçu</span>
                <span style={{ fontSize: '18px', fontWeight: '800', color: '#059669' }}>
                  {parsedResult.amount?.toLocaleString()} {parsedResult.currency}
                </span>
              </div>

              <div style={{ background: '#FFFFFF', padding: '10px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                <span style={{ fontSize: '11px', color: '#64748B', display: 'block' }}>Réf. Transaction</span>
                <span style={{ fontSize: '13px', fontWeight: '700', color: '#0F172A', fontFamily: 'monospace' }}>
                  {parsedResult.transactionId}
                </span>
              </div>

              <div style={{ background: '#FFFFFF', padding: '10px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                <span style={{ fontSize: '11px', color: '#64748B', display: 'block' }}>Expéditeur</span>
                <span style={{ fontSize: '13px', fontWeight: '700', color: '#0F172A' }}>
                  {parsedResult.senderName}
                </span>
              </div>

              {parsedResult.newBalance != null && (
                <div style={{ background: '#FFFFFF', padding: '10px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                  <span style={{ fontSize: '11px', color: '#64748B', display: 'block' }}>Nouveau Solde</span>
                  <span style={{ fontSize: '14px', fontWeight: '700', color: '#334155' }}>
                    {parsedResult.newBalance?.toLocaleString()} {parsedResult.currency}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSaveAsDraft}
              disabled={isAnalyzing}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '10px',
                border: 'none',
                background: '#059669',
                color: '#FFFFFF',
                fontSize: '14px',
                fontWeight: '800',
                cursor: isAnalyzing ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                boxShadow: '0 4px 12px rgba(5, 150, 105, 0.25)',
              }}
            >
              <ShieldCheck size={18} />
              <span>Enregistrer en Brouillon (Draft) à Confirmer</span>
            </button>
          </div>
        )}

        {/* Message de succès après création de brouillon */}
        {successDraft && (
          <div style={{ marginTop: '16px', padding: '14px', borderRadius: '12px', background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#047857', textAlign: 'center' }}>
            <h4 style={{ margin: '0 0 4px 0', fontSize: '14px', fontWeight: '800' }}>
              Brouillon créé avec succès !
            </h4>
            <p style={{ margin: 0, fontSize: '12px' }}>
              La transaction de <strong>{successDraft.amount?.toLocaleString()} {successDraft.currency}</strong> a été enregistrée au statut <em>Brouillon</em>. Vous pouvez la valider dans le journal.
            </p>
            <button
              type="button"
              onClick={onClose}
              style={{
                marginTop: '12px',
                padding: '8px 20px',
                borderRadius: '8px',
                border: 'none',
                background: '#047857',
                color: '#FFFFFF',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              Fermer et Voir les Transactions
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
