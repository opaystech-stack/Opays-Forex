import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/whatsapp/whatsapp_share_service.dart';
import '../../../core/widgets/app_card.dart';
import '../data/invoice_repository.dart';

/// InvoiceView — couche `presentation` de la facturation (R11.2, R11.3, R11.4).
///
/// ## Rôle
/// Affiche la Facture_PDF d'une Vente (avec son QR_Code embarqué par le Backend,
/// R11.2) et un bouton « Partager sur WhatsApp » à proximité (R11.3) qui
/// déclenche le Partage_WhatsApp via l'abstraction [WhatsAppShareService]
/// (R11.4).
///
/// ## Offline-first (pilier non négociable)
/// La récupération de la Facture_PDF passe par [InvoiceRepository.pdf], qui ne
/// bloque jamais sur le réseau : si aucun réseau n'est disponible, il enfile la
/// demande et renvoie un [InvoicePdfQueued] porteur d'un message français. Cette
/// vue affiche alors ce message **informatif** (jamais une erreur bloquante ni
/// un « connexion requise », R11.5) et propose une nouvelle tentative manuelle.
/// Le bouton de partage est masqué tant que la facture n'est pas disponible.
///
/// ## Rendu du document
/// L'App_Mobile ne dépend d'aucun moteur de rendu PDF tiers (offline-first,
/// data/batterie limitées) : le QR_Code est généré et embarqué côté Backend
/// dans la Facture_PDF. La vue présente donc le document dans un cadre dédié
/// (aperçu image si le Backend renvoie un rendu image, sinon carte « document »
/// explicite signalant que le QR_Code est inclus), puis offre le partage en une
/// action.
class InvoiceView extends ConsumerStatefulWidget {
  const InvoiceView({
    required this.saleId,
    this.invoiceLink,
    this.recipientPhone,
    super.key,
  });

  /// Identifiant de la Vente dont on affiche la Facture_PDF.
  final String saleId;

  /// Lien public éventuel de la Facture_PDF, ajouté au message WhatsApp pour
  /// que le destinataire puisse l'ouvrir (optionnel).
  final Uri? invoiceLink;

  /// Destinataire WhatsApp prérempli (optionnel) : à défaut, WhatsApp propose
  /// au Commercant de choisir le contact (R11.4).
  final String? recipientPhone;

  /// Construit le message français accompagnant le Partage_WhatsApp de la
  /// Facture_PDF (R11.4). Exposé pour la testabilité et la cohérence.
  static String shareMessage(String saleId, {Uri? invoiceLink}) {
    final buffer = StringBuffer('Voici votre facture OpaysBiz.');
    if (invoiceLink != null) {
      buffer
        ..write('\n')
        ..write(invoiceLink.toString());
    }
    return buffer.toString();
  }

  @override
  ConsumerState<InvoiceView> createState() => _InvoiceViewState();
}

class _InvoiceViewState extends ConsumerState<InvoiceView> {
  late Future<InvoicePdfResult> _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<InvoicePdfResult> _load() =>
      ref.read(invoiceRepositoryProvider).pdf(widget.saleId);

  void _reload() {
    setState(() {
      _future = _load();
    });
  }

  /// Déclenche le Partage_WhatsApp de la Facture_PDF (R11.4). En cas d'échec,
  /// informe le Commercant en français sans bloquer (message + nouvelle
  /// tentative possible).
  Future<void> _share(InvoicePdf invoice) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(whatsAppShareServiceProvider).shareInvoice(
            message: InvoiceView.shareMessage(
              invoice.saleId,
              invoiceLink: widget.invoiceLink,
            ),
            recipientPhone: widget.recipientPhone,
          );
    } on WhatsAppShareException catch (e) {
      if (!mounted) return;
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      key: const Key('invoice_view'),
      appBar: AppBar(title: const Text('Facture')),
      body: FutureBuilder<InvoicePdfResult>(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const _InvoiceLoading();
          }
          if (snapshot.hasError) {
            final message = snapshot.error is InvoiceException
                ? (snapshot.error! as InvoiceException).message
                : 'La facture est momentanément indisponible. '
                    'Veuillez réessayer.';
            return _InvoiceError(message: message, onRetry: _reload);
          }

          final result = snapshot.data!;
          return switch (result) {
            InvoicePdfReady(:final invoice) => _InvoiceReady(
                invoice: invoice,
                onShare: () => _share(invoice),
              ),
            InvoicePdfQueued(:final message) => _InvoiceQueued(
                message: message,
                onRetry: _reload,
              ),
          };
        },
      ),
    );
  }
}

/// Chargement local bref (jamais un message « connexion requise »).
class _InvoiceLoading extends StatelessWidget {
  const _InvoiceLoading();

  @override
  Widget build(BuildContext context) {
    return const Center(
      key: Key('invoice_loading'),
      child: CircularProgressIndicator(),
    );
  }
}

/// Facture disponible : aperçu du document (QR_Code embarqué, R11.2) et bouton
/// « Partager sur WhatsApp » à proximité (R11.3).
class _InvoiceReady extends StatelessWidget {
  const _InvoiceReady({required this.invoice, required this.onShare});

  final InvoicePdf invoice;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              _InvoicePreview(invoice: invoice),
            ],
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: FilledButton.icon(
              key: const Key('invoice_share_whatsapp'),
              onPressed: onShare,
              icon: const Icon(Icons.share_rounded),
              label: const Text('Partager sur WhatsApp'),
            ),
          ),
        ),
      ],
    );
  }
}

/// Cadre d'aperçu de la Facture_PDF. Le QR_Code est généré et embarqué par le
/// Backend ; la vue le présente avec le document (R11.2).
class _InvoicePreview extends StatelessWidget {
  const _InvoicePreview({required this.invoice});

  final InvoicePdf invoice;

  @override
  Widget build(BuildContext context) {
    final isImage = invoice.contentType.startsWith('image/');
    return AppCard(
      key: const Key('invoice_pdf_preview'),
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (isImage)
            ClipRRect(
              borderRadius: AppRadii.card,
              child: Image.memory(
                invoice.bytes,
                fit: BoxFit.contain,
                errorBuilder: (_, __, ___) => const _DocumentPlaceholder(),
              ),
            )
          else
            const _DocumentPlaceholder(),
          const SizedBox(height: AppSpacing.md),
          Row(
            key: const Key('invoice_qr_note'),
            children: [
              const Icon(
                Icons.qr_code_2_rounded,
                color: DesignTokens.accent,
                size: 22,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  'QR code inclus pour vérifier la facture.',
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Représentation visuelle du document lorsque l'aperçu image n'est pas
/// disponible (cas standard d'une Facture_PDF).
class _DocumentPlaceholder extends StatelessWidget {
  const _DocumentPlaceholder();

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Semantics(
      label: 'Facture PDF prête à être partagée',
      child: Container(
        height: 240,
        decoration: BoxDecoration(
          color: DesignTokens.surfaceMuted,
          borderRadius: AppRadii.card,
          border: Border.all(color: DesignTokens.border),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(
              Icons.picture_as_pdf_rounded,
              color: DesignTokens.accent,
              size: 56,
            ),
            const SizedBox(height: AppSpacing.md),
            Text('Facture PDF', style: text.titleMedium),
            const SizedBox(height: AppSpacing.xs),
            Text('Prête à être partagée', style: text.bodyMedium),
          ],
        ),
      ),
    );
  }
}

/// Demande de Facture_PDF enfilée faute de réseau (R11.5) : message français
/// informatif, non bloquant (jamais une erreur ni « connexion requise »).
class _InvoiceQueued extends StatelessWidget {
  const _InvoiceQueued({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: AppCard(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.schedule_rounded,
                color: DesignTokens.accent,
                size: 40,
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                'Facture en attente',
                style: text.titleMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.sm),
              Text(
                message,
                key: const Key('invoice_queued_message'),
                style: text.bodyMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.lg),
              OutlinedButton(
                key: const Key('invoice_retry'),
                onPressed: onRetry,
                child: const Text('Réessayer'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Échec de génération de la Facture_PDF côté Backend (R11.x) : message
/// français + nouvelle tentative.
class _InvoiceError extends StatelessWidget {
  const _InvoiceError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: AppCard(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.error_outline_rounded,
                color: DesignTokens.danger,
                size: 40,
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                message,
                key: const Key('invoice_error'),
                style: text.bodyMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.lg),
              FilledButton(
                key: const Key('invoice_error_retry'),
                onPressed: onRetry,
                child: const Text('Réessayer'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
