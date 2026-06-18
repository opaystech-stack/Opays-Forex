# services/ai — Microservices IA (Python FastAPI)

Capacités IA d'OpaysBiz, isolées en microservices indépendants, appelés par le backend via
des interfaces d'abstraction. Modèles interchangeables.

## Services prévus
- **ocr-service** — OCR de factures/reçus (**PaddleOCR**) + extraction structurée.
- **voice-service** — reconnaissance vocale (**Whisper**) + NLU (extraction d'entités
  commerciales : produit, quantité, prix, client, magasin).
- **assistant-service** — assistant conversationnel (**LLM open-source** Llama/Mistral) +
  **RAG** (Qdrant/ChromaDB) + génération de requêtes SQL pour les questions chiffrées.

## Prérequis
Python 3.11+ (détecté : 3.11.6).
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## Lancement (dev)
```powershell
uvicorn app.main:app --reload --port 8000
```

## Notes
- Mode offline mobile : modèles légers (Whisper tiny/base, LLM quantisé 4-bit) côté appareil ;
  ce service héberge les traitements lourds côté serveur (online).
- Les modèles volumineux ne sont PAS committés (voir `.gitignore`), à télécharger/monter via
  un volume ou un stockage objet.

> ⚠️ Ne pas lancer `uvicorn --reload` en commande bloquante côté agent : process d'arrière-plan.
