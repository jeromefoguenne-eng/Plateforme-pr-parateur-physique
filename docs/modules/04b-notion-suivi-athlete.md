---
title: "03.b. Notion : Espace Tout-en-Un de Suivi Athlète"
description: "Concevoir un espace Notion relationnel complet pour le suivi d'un athlète : dossier individuel, planification, tests, RPE/Hooper, formulaire mobile et nutrition."
---

# 03.b. Notion : Espace Tout-en-Un de Suivi Athlète

<div class="course-content justified-text">

Après avoir conçu des outils de collecte sous tableur (Excel), il est essentiel de maîtriser un **environnement collaboratif moderne et modulaire** comme **Notion**. Là où Excel excelle pour le calcul matriciel, les ratios ACWR complexes et l'automatisation statistique, **Notion** permet de centraliser la **relation athlète–préparateur physique** dans une interface claire, accessible sur smartphone sans risque d'écraser des formules.

<div style="margin: 1.5rem 0; padding: 1.25rem 1.5rem; background: linear-gradient(135deg, rgba(2, 132, 199, 0.08) 0%, rgba(16, 185, 129, 0.08) 100%); border: 1px solid var(--vp-c-brand-1); border-radius: 12px;">
  <h3 style="margin-top: 0; color: var(--vp-c-brand-1);">🔗 Exemple réel complet à explorer : Espace de Serge Dupont (10 000 m)</h3>
  <p style="margin-bottom: 1rem;">
    Consultez directement l'espace Notion complet réalisé pour le cas fictif de <strong>Serge Dupont (28 ans, spécialiste du 10 000 m)</strong> afin d'observer l'architecture relationnelle et les différentes applications en conditions réelles :
  </p>
  <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
    <a href="https://handsome-hat-8b3.notion.site/Espace-Pr-paration-Physique-Serge-Dupont-28-ans-10-000-m-42f749ed801381bc8f0ed3dd697219b1" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 10px 18px; background: var(--vp-c-brand-1); color: #fff; border-radius: 8px; font-weight: 700; text-decoration: none;">
      🚀 Ouvrir l'Espace Notion Serge Dupont →
    </a>
    <a href="https://app.notion.com/p/430749ed80138045a448c6aa495b87bb?pvs=106" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 10px 18px; background: var(--vp-c-bg); color: var(--vp-c-brand-1); border: 1px solid var(--vp-c-brand-1); border-radius: 8px; font-weight: 700; text-decoration: none;">
      📝 Voir le Formulaire Quiz Quotidien →
    </a>
  </div>
</div>

---

## 1. Architecture d'un espace Notion pour la préparation physique

Un espace Notion professionnel repose sur des **bases de données interconnectées (Relations)** plutôt que sur de simples pages statiques. Dans l'exemple de Serge Dupont, **7 briques applicatives** collaborent :

1. **A. Dossier Individuel de l'Athlète** : profil anthropométrique, objectifs chronométriques, historique blessures (vigilance tendon d'Achille) et synthèse périodique.
2. **B. Bibliothèque d'Exercices** : fiches techniques de renforcement, pliométrie et prophylaxie (ex. protocole excentrique d'Alfredson).
3. **C. Planification des Séances** : calendrier hebdomadaire relié aux exercices de la bibliothèque et aux articles de veille.
4. **D. Suivi des Tests Physiques** : historique longitudinal (VMA, CMJ, profil force-vitesse).
5. **E. Suivi Quotidien Charge & Récupération (RPE / Hooper)** : journal d'état de forme matinal et de charge de séance avec système de feu tricolore.
6. **F. Formulaire Mobile (Quiz Quotidien Athlète)** : interface de saisie épurée sur smartphone qui alimente automatiquement la base de récolte.
7. **G. Nutrition & Récupération** : menu hebdomadaire calibré à la charge d'entraînement, fiches recettes et repères d'hydratation.

<div class="course-image-block">
  <img src="/images/notion-serge-dupont-accueil.png" alt="Page d'accueil de l'espace Notion Serge Dupont et dossier individuel" class="course-img" loading="lazy" />
  <span class="img-caption">Figure 1 : Page d'accueil de l'Espace Préparation Physique de Serge Dupont — dossier individuel, synthèse de semaine et accès aux bases relationnelles.</span>
</div>

---

## 2. Suivi Quotidien RPE & Hooper (Journal & Consignes Athlète)

Dans la base **E. Suivi Quotidien Charge & Récupération**, l'athlète dispose :
- **De consignes explicites en haut de page** précisant les champs à remplir chaque soir (heures de sommeil, 4 items de Hooper de 1 à 7, douleur tendineuse de 0 à 10, RPE de Foster de 1 à 10 et durée en minutes) et rappelant de ne pas toucher aux colonnes réservées au staff.
- **De dates pré-préparées pour les jours suivants**, permettant à l'athlète de compléter sa journée en 30 secondes sans créer d'erreurs de format.

<div class="course-image-block">
  <img src="/images/notion-serge-dupont-rpe.png" alt="Base de données Suivi Quotidien RPE et Hooper avec consignes et dates préparées" class="course-img" loading="lazy" />
  <span class="img-caption">Figure 2 : Base E. Suivi Quotidien Charge & Récupération (RPE / Hooper) — consignes athlète en en-tête, fiches datées préparées à l'avance et indicateurs feu tricolore du staff.</span>
</div>

---

## 3. Récolte Mobile via Formulaire Notion (Quiz Quotidien)

Pour éviter que l'athlète ne modifie par inadvertance la structure de la base de données ou les décisions du staff, Notion permet de générer une **vue Formulaire** (`+ → Formulaire`) directement connectée à une base de récolte :
- L'athlète ne voit que les questions qui le concernent (Sommeil, Hooper, Douleur Achille, Session-RPE, Remarques).
- Les colonnes d'analyse (`Statut_Staff`, `Feu_Tricolore`, `Decision_Staff`) restent **masquées** sur le formulaire.
- Chaque envoi crée instantanément une nouvelle ligne horodatée dans la base **Données Récoltées**.

<div class="course-image-block">
  <img src="/images/notion-serge-dupont-quiz.png" alt="Formulaire interactif Notion pour le Quiz Quotidien Athlète" class="course-img" loading="lazy" />
  <span class="img-caption">Figure 3 : Formulaire interactif Notion « Questionnaire Quotidien Athlète — Serge Dupont » prêt pour la saisie mobile.</span>
</div>

---

## 4. Nutrition, Planification & Recettes Illustrées

Notion permet également d'intégrer sur le même portail les **recommandations nutritionnelles** adaptées au calendrier d'entraînement (recharge glucidique avant séance clé ou sortie longue, apports protéiques post-séance, oméga-3 et soutien tendineux), avec un menu hebdomadaire structuré en tableau et des recettes illustrées.

<div class="course-image-block">
  <img src="/images/notion-serge-dupont-nutrition.png" alt="Page Nutrition et Récupération avec menu hebdomadaire et recettes illustrées" class="course-img" loading="lazy" />
  <span class="img-caption">Figure 4 : Page Nutrition & Récupération — menu hebdomadaire calibré à la charge d'entraînement et fiches recettes illustrées.</span>
</div>

---

## 5. Synthèse : Quand choisir Excel vs Notion ?

| Critère | Microsoft Excel | Notion |
| :--- | :--- | :--- |
| **Calculs complexes (ACWR, monotonie, écart-type)** | ⭐⭐⭐⭐⭐ Natif et instantané | ⭐⭐ Limité (formules par ligne uniquement) |
| **Saisie mobile par l'athlète** | ⭐⭐ Risque d'écraser des formules | ⭐⭐⭐⭐⭐ Formulaire natif sécurisé |
| **Centralisation (vidéos, fiches, menus, veille)** | ⭐ Non adapté | ⭐⭐⭐⭐⭐ Pages riches, médias, relations |
| **Stratégie recommandée** | **Calcul & analyse approfondie** (export CSV depuis Notion si besoin) | **Interface terrain, collecte quotidienne & portail athlète** |

---

## 🏋️‍♂️ Travail pratique associé : Concevoir l'espace Notion de Clara Martin

Mettez en pratique l'ensemble des applications Notion vues dans ce chapitre sur le cas de **Clara Martin (23 ans, Triathlon Distance Olympique)** :

<div style="margin: 1.25rem 0; padding: 1.25rem; background: var(--vp-c-bg-soft); border-radius: 12px; border: 1px solid var(--vp-c-divider);">
  <h3 style="margin-top: 0;">📦 Fichiers de travail à télécharger</h3>
  <p style="margin-bottom: 1rem; color: var(--vp-c-text-2);">
    Téléchargez la fiche de consignes complètes (Word) et le classeur Excel contenant les données brutes de Clara Martin à intégrer dans votre espace Notion :
  </p>
  <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
    <a href="/Plateforme-pr-parateur-physique/documents/Exercice-Notion.docx" download="Exercice-Notion-Espace-Athlete.docx" style="display: inline-block; padding: 10px 16px; background: var(--vp-c-brand-1); color: #fff; border-radius: 8px; font-weight: 700; text-decoration: none;">
      📄 Consignes de l'exercice (.docx)
    </a>
    <a href="/Plateforme-pr-parateur-physique/documents/Exercice-Notion-Donnees-Brutes.xlsx" download="Exercice-Notion-Donnees-Brutes.xlsx" style="display: inline-block; padding: 10px 16px; background: #059669; color: #fff; border-radius: 8px; font-weight: 700; text-decoration: none;">
      📊 Données brutes de l'athlète (.xlsx)
    </a>
  </div>
</div>

</div>
