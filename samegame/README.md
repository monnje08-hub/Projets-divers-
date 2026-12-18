# SameGame — Psion Revo (EPOC32)

Reproduction fidèle du jeu **SameGame** du **Psion Revo (EPOC32)**, conçue en React + TypeScript + Vite, entièrement hors ligne, sans publicité et compatible **Android (APK Capacitor)** et **iPhone (PWA installable)**.

## Fonctionnalités
- **Règles exactes Psion Revo** : grille `20×10` (ou `10×20` en mode vertical), adjacence orthogonale, sélection en **2 taps** (ou option **1 tap**), gravité verticale puis décalage à gauche des colonnes vides, score $(n - 2)^2$ et bonus **+1 000 pts** sur plateau vidé.
- **3 styles visuels** : **Clair** (papier mat `#F4F3EF`), **Sombre** (ardoise `#18191B`) et **Rétro Psion 1999** (billes pixelisées 24×24 en 3 teintes de gris d'origine, option teinte écran *Vert sauge LCD*, audio piézoélectrique et icône batterie EPOC32).
- **Personnalisation** : 3, 4 ou 5 couleurs, palettes sobres prédéfinies + sélecteur de couleurs libre, repères géométriques discrets, annulation multi-coups.
- **Meilleurs scores Top 10** : classements séparés par mode (`3/4/5` couleurs × `Horizontal 20×10` / `Vertical 10×20`) avec saisie du nom.

## Installation sur iPhone (PWA hors ligne)
1. Ouvrez le lien GitHub Pages dans **Safari**.
2. Touchez **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
3. L'application s'ouvre en plein écran et fonctionne ensuite 100 % hors ligne.

## Développement & Compilation Android
```bash
npm install
npm run dev          # Serveur local
npm test             # Tests unitaires (Vitest)
npm run build        # Build web + PWA (dist/sw.js)
npx cap sync android
cd android && ./gradlew assembleDebug
```
