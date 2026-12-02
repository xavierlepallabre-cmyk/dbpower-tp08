# DBPower · TP08 — Serrage contrôlé et allongement des vis

Parcours guidé du TP08 du Bac Pro TIIN (Lycée Alexis de Tocqueville) : préparation et tirage au sort, points d'arrêt A, B et C avec code enseignant, essais de serrage vis par vis, relevés, exploitation masquée jusqu'au déblocage par l'enseignant.

## Deux usages, une seule application

| | PC du banc (Windows) | Tablette Android |
|---|---|---|
| Ouverture | `Lancer-TP08.cmd` (ou `Lancer-TP08-relais.cmd`) | adresse GitHub Pages dans Chrome, puis « Installer l'application » |
| Mesures | banc réel (lecture seule, `GET http://192.168.0.254:5000/data`, 1 Hz) ou simulation | banc réel, tablette sur le Wi-Fi du banc, après l'autorisation « réseau local » de Chrome ; ou simulation |
| Usage | essais du TP | essais du TP au poste, entraînement en simulation |

Sur tablette, la lecture du banc passe par la permission « Local Network Access » de Chrome (requête `fetch` avec `targetAddressSpace: 'local'`) : Chrome demande une fois l'autorisation d'accéder aux appareils du réseau local. Une seule application doit lire le banc à la fois (PC ou tablette).

L'application ne commande ni le serrage, ni le vérin, ni le Raspberry Pi du banc. Sur tablette, elle fonctionne hors ligne une fois installée.

Code enseignant par défaut : `TP08`, à changer dans l'espace professeur (sur chaque poste ou tablette). Notice complète : `LISEZMOI.txt`.

## Application Android (APK) — recommandée pour les tablettes

L'APK lit le banc directement (lecture seule), sans dépendre des réglages de Chrome, et fonctionne sans Internet. Il est fabriqué automatiquement par GitHub Actions à chaque mise à jour de `main` (dossier `android/`, workflow `.github/workflows/apk.yml`) et publié ici :

**https://github.com/xavierlepallabre-cmyk/dbpower-tp08/releases/download/apk/DBPower-TP08.apk**

Installation sur la tablette : télécharger le fichier, l'ouvrir, autoriser l'installation depuis cette source si Android le demande. Les exports (JSON, CSV) vont dans *Téléchargements/DBPower TP08* ; « Imprimer » ouvre l'impression Android (PDF possible).

Signature : la clé est rangée dans les secrets du dépôt (`TP08_KEYSTORE`, `TP08_KEYSTORE_PASSWORD`), jamais dans les fichiers. Avec ces secrets, une nouvelle version s'installe par-dessus l'ancienne sans effacer les TP enregistrés. Sans eux, chaque compilation utilise une clé temporaire.

## Mise à jour

Après une modification, changer `VERSION` dans `sw.js` (version web) ; l'APK est reconstruit tout seul.

---

Conception originale : Xavier Le Pallabre  
Ressource pédagogique développée à titre personnel, avec l'assistance d'outils d'intelligence artificielle.  
© 2026 Xavier Le Pallabre — Attribution de l'auteur original à conserver lors des réutilisations et adaptations, conformément à la licence applicable.

Licence : [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr)
