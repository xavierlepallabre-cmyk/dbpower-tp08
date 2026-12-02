# DBPower · TP08 — Serrage contrôlé et allongement des vis

Parcours guidé du TP08 du Bac Pro TIIN (Lycée Alexis de Tocqueville) : préparation et tirage au sort, points d'arrêt A, B et C avec code enseignant, essais de serrage vis par vis, relevés, exploitation masquée jusqu'au déblocage par l'enseignant.

## Deux usages, une seule application

| | PC du banc (Windows) | Tablette Android |
|---|---|---|
| Ouverture | `Lancer-TP08.cmd` (ou `Lancer-TP08-relais.cmd`) | adresse GitHub Pages dans Chrome, puis « Installer l'application » |
| Mesures | banc réel (lecture seule, `GET http://192.168.0.254:5000/data`, 1 Hz) ou simulation | **simulation uniquement** : une page https ne peut pas lire le banc en http |
| Usage | essais notés du TP | entraînement, découverte du déroulé |

L'application ne commande ni le serrage, ni le vérin, ni le Raspberry Pi du banc. Sur tablette, elle fonctionne hors ligne une fois installée.

Code enseignant par défaut : `TP08`, à changer dans l'espace professeur (sur chaque poste ou tablette). Notice complète : `LISEZMOI.txt`.

## Mise à jour

Après une modification, changer `VERSION` dans `sw.js` pour que les tablettes récupèrent les nouveaux fichiers.

---

Conception originale : Xavier Le Pallabre  
Ressource pédagogique développée à titre personnel, avec l'assistance d'outils d'intelligence artificielle.  
© 2026 Xavier Le Pallabre — Attribution de l'auteur original à conserver lors des réutilisations et adaptations, conformément à la licence applicable.

Licence : [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr)
