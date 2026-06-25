/// Décodage **sans vérification** des revendications (claims) d'un JWT — utilitaire
/// `core` pur (aucune dépendance Flutter, réseau ou plugin).
///
/// L'App_Mobile ne possède pas le secret de signature : la vérification du jeton
/// reste l'affaire exclusive du Backend. Ce décodeur se contente d'extraire le
/// **payload** (revendications) du jeton d'accès pour piloter l'UI côté client
/// (Tenant courant, Role RBAC effectif). Lire ces revendications n'accorde aucun
/// privilège : l'autorisation réelle est toujours imposée par le Backend
/// (OWASP A01 — défense en profondeur, jamais substitut).
///
/// Conformément au steering sécurité, **aucun secret n'est journalisé** : ce
/// module ne fait que lire/parses des chaînes et ne loggue rien.
library;

import 'dart:convert';

/// Décode le payload d'un JWT (`header.payload.signature`) et renvoie les
/// revendications sous forme de `Map`, ou `null` si le jeton est absent, malformé
/// ou non décodable.
///
/// Tolérant par conception : toute anomalie (jeton vide, segments manquants,
/// base64/JSON invalide) renvoie `null` plutôt que de lever — l'appelant traite
/// alors la session comme dépourvue d'identité (aucune fonction sensible).
Map<String, dynamic>? decodeJwtClaims(String? token) {
  if (token == null) return null;
  final trimmed = token.trim();
  if (trimmed.isEmpty) return null;

  final segments = trimmed.split('.');
  if (segments.length != 3) return null;

  try {
    final normalized = base64Url.normalize(segments[1]);
    final decoded = utf8.decode(base64Url.decode(normalized));
    final parsed = jsonDecode(decoded);
    return parsed is Map<String, dynamic> ? parsed : null;
  } catch (_) {
    return null;
  }
}
