import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

/// Configuration de localisation OpaysBiz — **mono-langue française** (R19.7).
///
/// L'App_Mobile affiche l'ensemble des libellés, invites et messages en français
/// quel que soit le réglage de langue de l'appareil, et **ne propose aucun
/// sélecteur de langue**. La locale est donc forcée au niveau `MaterialApp` via
/// [locale], [supportedLocales], [localizationsDelegates] et
/// [localeResolutionCallback].
///
/// Les langues locales (lingala/swahili) sont hors périmètre MVP (steering
/// produit) : ne pas ajouter de bascule de langue sans validation explicite.
abstract final class AppLocalization {
  /// Locale unique forcée pour toute l'application.
  static const Locale locale = Locale('fr');

  /// Locales supportées (uniquement le français au MVP).
  static const List<Locale> supportedLocales = [locale];

  /// Delegates fournissant les traductions françaises des widgets natifs
  /// (Material, Widgets, Cupertino) — dates, sélecteurs, libellés système.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates = [
    GlobalMaterialLocalizations.delegate,
    GlobalWidgetsLocalizations.delegate,
    GlobalCupertinoLocalizations.delegate,
  ];

  /// Résout toujours vers le français, en ignorant la préférence de l'appareil
  /// (R19.7). Signature compatible avec `MaterialApp.localeResolutionCallback`.
  static Locale localeResolutionCallback(
    Locale? deviceLocale,
    Iterable<Locale> supported,
  ) =>
      locale;
}
