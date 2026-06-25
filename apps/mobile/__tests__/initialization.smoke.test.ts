/**
 * Tests smoke d'initialisation (tâche 2.4 — Req. 2.1 à 2.10).
 *
 * Ces tests vérifient les invariants d'initialisation du projet Expo (Phase B). Ce sont des
 * tests de configuration/intégration déterministes, sans serveur de dev ni réseau :
 *
 *   - Req. 2.1  : SDK Expo épinglé (version exacte, aucune plage ^/~/x) pour `expo` et `expo-*`.
 *   - Req. 2.2  : Expo Router = unique source de routes (main = expo-router/entry, plugin
 *                 expo-router déclaré, fichiers de route sous app/, aucune table de routes
 *                 impérative type react-navigation).
 *   - Req. 2.3  : TypeScript strict (tsconfig étend expo/tsconfig.base + strict:true ; scripts
 *                 typecheck / build:check exécutent `tsc --noEmit`).
 *   - Req. 2.4  : une erreur de type fait échouer la compilation (vérifié en exécutant `tsc`
 *                 sur un fichier temporaire contenant une erreur de type → code de sortie ≠ 0),
 *                 tandis qu'un fichier valide compile (code de sortie 0). Aucun fichier en
 *                 erreur n'est laissé dans l'arbre (nettoyage systématique).
 *   - Req. 2.5  : `@opaysbiz/shared-types` réutilisé via dépendance workspace, sans copie locale.
 *   - Req. 2.6  : profils EAS Build development + production (artefact Android .apk/.aab).
 *   - Req. 2.7  : canaux EAS Update liés aux profils EAS Build.
 *   - Req. 2.8  : Jest + React Native Testing Library (preset jest-expo, mode run-once).
 *   - Req. 2.9  : code de sortie de la suite câblé (`npm test` = `jest --ci`).
 *   - Req. 2.10 : fast-check intégré pour les tests basés sur les propriétés.
 *
 * Ce fichier n'implémente AUCUNE propriété de conception numérotée (Property 1..59).
 */
import { describe, it, expect } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const APP_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '..', '..');

function readJson(relFromAppRoot: string): Record<string, unknown> {
  const full = path.join(APP_ROOT, relFromAppRoot);
  return JSON.parse(fs.readFileSync(full, 'utf8')) as Record<string, unknown>;
}

const pkg = readJson('package.json');
const appJson = readJson('app.json');
const easJson = readJson('eas.json');
const tsconfig = readJson('tsconfig.json');

/** Une version est « épinglée » si elle est exacte : pas de plage (^ ~ >= <= > <), pas de
 *  joker (x * X), pas d'union (||) ni d'intervalle ( - ). Ex. valide : "56.0.12". */
function isPinnedExactVersion(spec: string): boolean {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(spec.trim());
}

describe('Initialisation Expo (smoke) — Req. 2.1 à 2.10', () => {
  describe('Req. 2.1 — SDK Expo épinglé (versions exactes)', () => {
    const deps = (pkg.dependencies ?? {}) as Record<string, string>;
    const devDeps = (pkg.devDependencies ?? {}) as Record<string, string>;
    const allDeps = { ...deps, ...devDeps };

    const expoEntries = Object.entries(allDeps).filter(
      ([name]) => name === 'expo' || name.startsWith('expo-'),
    );

    it('déclare une dépendance `expo`', () => {
      expect(deps.expo).toBeDefined();
    });

    it('épingle `expo` à une version exacte (aucune plage)', () => {
      expect(isPinnedExactVersion(deps.expo as string)).toBe(true);
    });

    it.each(expoEntries)('épingle `%s` (%s) à une version exacte', (_name, spec) => {
      expect(isPinnedExactVersion(spec)).toBe(true);
    });
  });

  describe('Req. 2.2 — Expo Router unique source de routes', () => {
    it('définit le point d’entrée expo-router (`main` = expo-router/entry)', () => {
      expect(pkg.main).toBe('expo-router/entry');
    });

    it('déclare le plugin expo-router dans app.json', () => {
      const plugins = ((appJson.expo as Record<string, unknown>).plugins ?? []) as unknown[];
      expect(plugins).toContain('expo-router');
    });

    it('active experiments.typedRoutes', () => {
      const experiments = (appJson.expo as Record<string, unknown>).experiments as
        | Record<string, unknown>
        | undefined;
      expect(experiments?.typedRoutes).toBe(true);
    });

    it('héberge les fichiers de route sous app/ (routage par fichiers)', () => {
      const appDir = path.join(APP_ROOT, 'app');
      expect(fs.existsSync(path.join(appDir, '_layout.tsx'))).toBe(true);
      expect(fs.existsSync(path.join(appDir, 'index.tsx'))).toBe(true);
    });

    it('ne déclare aucune table de routes impérative (react-navigation)', () => {
      const deps = (pkg.dependencies ?? {}) as Record<string, string>;
      const navLibs = Object.keys(deps).filter(
        (name) =>
          name === '@react-navigation/native' ||
          name === '@react-navigation/native-stack' ||
          name === 'react-router' ||
          name === 'react-router-native',
      );
      expect(navLibs).toEqual([]);
    });
  });

  describe('Req. 2.3 — TypeScript strict', () => {
    it('étend expo/tsconfig.base', () => {
      expect(tsconfig.extends).toBe('expo/tsconfig.base');
    });

    it('active strict + drapeaux de rigueur supplémentaires', () => {
      const opts = tsconfig.compilerOptions as Record<string, unknown>;
      expect(opts.strict).toBe(true);
      expect(opts.noImplicitAny).toBe(true);
      expect(opts.strictNullChecks).toBe(true);
    });

    it('expose des scripts typecheck / build:check exécutant tsc --noEmit', () => {
      const scripts = (pkg.scripts ?? {}) as Record<string, string>;
      expect(scripts.typecheck).toContain('tsc --noEmit');
      expect(scripts['build:check']).toContain('tsc --noEmit');
    });
  });

  describe('Req. 2.4 — une erreur de type fait échouer la compilation', () => {
    const tscBin = require.resolve('typescript/bin/tsc');

    /** Compile un unique fichier source via un tsconfig temporaire héritant du tsconfig strict
     *  du projet, et renvoie le code de sortie de `tsc --noEmit`. Nettoyage garanti. */
    function compileSnippet(source: string): { status: number; output: string } {
      const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const srcFile = path.join(APP_ROOT, `__tmp_tc_${stamp}.ts`);
      const cfgFile = path.join(APP_ROOT, `__tmp_tsconfig_${stamp}.json`);
      const tmpConfig = {
        extends: './tsconfig.json',
        compilerOptions: { noEmit: true, skipLibCheck: true },
        include: [path.basename(srcFile)],
      };
      try {
        fs.writeFileSync(srcFile, source, 'utf8');
        fs.writeFileSync(cfgFile, JSON.stringify(tmpConfig), 'utf8');
        const res = spawnSync(
          process.execPath,
          [tscBin, '--noEmit', '-p', path.basename(cfgFile)],
          { cwd: APP_ROOT, encoding: 'utf8' },
        );
        return {
          status: res.status ?? -1,
          output: `${res.stdout ?? ''}${res.stderr ?? ''}`,
        };
      } finally {
        for (const f of [srcFile, cfgFile]) {
          if (fs.existsSync(f)) fs.rmSync(f);
        }
      }
    }

    it('compile un fichier valide avec un code de sortie 0', () => {
      const { status } = compileSnippet('export const x: number = 42;\n');
      expect(status).toBe(0);
    });

    it('échoue (code de sortie ≠ 0) sur une erreur de type', () => {
      const { status, output } = compileSnippet(
        "export const x: number = 'pas un nombre';\n",
      );
      expect(status).not.toBe(0);
      // TS2322 : Type 'string' is not assignable to type 'number'.
      expect(output).toMatch(/TS2322|not assignable/);
    });
  });

  describe('Req. 2.5 — shared-types réutilisé via workspace, sans copie locale', () => {
    it('référence @opaysbiz/shared-types comme dépendance workspace', () => {
      const deps = (pkg.dependencies ?? {}) as Record<string, string>;
      const spec = deps['@opaysbiz/shared-types'];
      expect(spec).toBeDefined();
      // Dépendance résolue par les workspaces npm : protocole workspace ou wildcard, jamais
      // un chemin de fichier relatif (qui trahirait une copie hors workspace).
      expect(spec).not.toMatch(/^(file:|link:|\.\.?\/)/);
    });

    it('ne contient aucune copie locale de shared-types dans apps/mobile', () => {
      const forbidden = [
        path.join(APP_ROOT, 'shared-types'),
        path.join(APP_ROOT, 'src', 'shared-types'),
        path.join(APP_ROOT, 'packages'),
      ];
      for (const p of forbidden) {
        expect(fs.existsSync(p)).toBe(false);
      }
    });

    it('expose un alias tsconfig pointant vers le package partagé du monorepo', () => {
      const opts = tsconfig.compilerOptions as Record<string, unknown>;
      const paths = (opts.paths ?? {}) as Record<string, string[]>;
      const alias = paths['@opaysbiz/shared-types'];
      expect(alias).toBeDefined();
      expect(alias?.[0]).toContain('packages/shared-types');
    });

    it('confirme que le package partagé existe à la racine du monorepo', () => {
      const sharedPkgPath = path.join(REPO_ROOT, 'packages', 'shared-types', 'package.json');
      expect(fs.existsSync(sharedPkgPath)).toBe(true);
      const sharedPkg = JSON.parse(fs.readFileSync(sharedPkgPath, 'utf8')) as { name?: string };
      expect(sharedPkg.name).toBe('@opaysbiz/shared-types');
    });
  });

  describe('Req. 2.6 / 2.7 — EAS Build profils + canaux EAS Update', () => {
    const build = (easJson.build ?? {}) as Record<string, Record<string, unknown> | undefined>;

    it('définit un profil de build development et production', () => {
      expect(build.development).toBeDefined();
      expect(build.production).toBeDefined();
    });

    it('lie chaque profil à un canal EAS Update', () => {
      expect(build.development?.channel).toBe('development');
      expect(build.production?.channel).toBe('production');
    });

    it('produit un artefact Android installable pour chaque profil', () => {
      for (const profile of ['development', 'production'] as const) {
        const android = build[profile]?.android as Record<string, unknown> | undefined;
        expect(android?.buildType).toMatch(/^(apk|app-bundle)$/);
      }
    });
  });

  describe('Req. 2.8 / 2.9 / 2.10 — outillage de test', () => {
    const devDeps = (pkg.devDependencies ?? {}) as Record<string, string>;
    const scripts = (pkg.scripts ?? {}) as Record<string, string>;
    const jestCfg = (pkg.jest ?? {}) as Record<string, unknown>;

    it('utilise le preset jest-expo', () => {
      // La config Jest est multi-projets : un projet « expo » (preset jest-expo) pour les tests
      // RN/composants, et un projet « node » pour la couche Data pure (SQLite/sql.js) qui doit
      // s'exécuter hors de l'environnement navigateur simulé. On vérifie que le preset jest-expo
      // est présent, qu'il soit déclaré au niveau racine ou dans l'un des projets.
      const projects = (jestCfg.projects ?? []) as Array<Record<string, unknown>>;
      const presets = [
        jestCfg.preset,
        ...projects.map((p) => p.preset),
      ];
      expect(presets).toContain('jest-expo');
      expect(devDeps['jest-expo']).toBeDefined();
    });

    it('intègre React Native Testing Library', () => {
      expect(devDeps['@testing-library/react-native']).toBeDefined();
    });

    it('intègre fast-check pour les tests basés sur les propriétés', () => {
      expect(devDeps['fast-check']).toBeDefined();
    });

    it('câble le code de sortie en mode run-once (jest --ci)', () => {
      expect(scripts.test).toBe('jest --ci');
    });
  });
});
