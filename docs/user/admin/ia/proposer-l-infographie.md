---
title: Proposer l'infographie
description: Proposer ou masquer l'infographie des réunions, y ajouter l'infographie illustrée dessinée par l'IA, décider qui peut s'en servir, et savoir d'où viennent sa mise en page, son logo et ses couleurs.
sidebar:
  order: 4
---

**Administration → Après la réunion → Infographies** : la page montre d'emblée l'**Infographie de
compte rendu** — **Proposer l'infographie**, **Proposer aussi l'infographie illustrée** et son **Moteur
de rendu** — puis, en bas, la carte **Ce qu'elles portent, et qui les génère**. L'infographie est une
page visuelle de la réunion : l'IA en écrit le contenu à partir de la transcription, des actions et des
notes, puis il est mis en page avec le logo et les couleurs de l'organisation.

## Étapes

1. **Proposer l'infographie** : **Proposée** ou **Masquée**. Elle est proposée par défaut.
2. Cliquez **Enregistrer**, en bas de la page.

## Résultat

- **Proposée** : la tuile **Infographie** apparaît dans la carte de génération, et
  l'invitation **Créer une infographie** sur les réunions résumées, pour chaque compte dont un groupe
  donne le droit. Au départ, le groupe « Défaut » le donne : tout le monde en profite.
- **Masquée** : la tuile et l'invitation disparaissent pour tous, quels que soient les groupes, et toute
  nouvelle génération est refusée. Les infographies déjà créées restent visibles et supprimables.

## Proposer aussi l'infographie illustrée

Sous le premier interrupteur, **Proposer aussi l'infographie illustrée** ajoute une seconde infographie,
dessinée entièrement par le modèle d'image — des dessins, une mise en page libre. Elle est **éteinte par
défaut**.

1. Allumez **Proposer aussi l'infographie illustrée**.
2. Choisissez le **Moteur de rendu**, c'est-à-dire le modèle d'image qui dessine — voir plus bas.
3. Lisez ce que l'écran annonce : ce que coûte chaque image, et — sous **Voir la consigne envoyée au
   modèle** — le texte exact envoyé.
4. Cliquez **Enregistrer**, en bas de la page.

Vos utilisateurs trouvent alors un choix **En gabarit** / **Illustrée** dans la carte de génération, et un
second bouton, **Créer une infographie illustrée**, dans l'onglet **Résumé** — voir
[Créer une infographie illustrée](../../fonctionnalites/resumes/creer-une-infographie-illustree.md).

Avant de l'allumer :

- **Chaque image est facturée** sur la clé OpenAI, plus cher qu'une infographie en gabarit. Elle a sa
  propre ligne, **Infographies illustrées**, dans **Fournisseurs et coûts → Consommation**, dès qu'une image a été
  dessinée sur la période.
- **Les couleurs de l'organisation n'y sont pas garanties**, et un mot peut y être mal écrit : le modèle
  compose librement. Celle en gabarit reste la version fidèle. Les **logos**, eux, y sont : celui de
  l'entreprise (**L'organisation → Identité**) et celui du tag de la réunion sont ajoutés tels
  quels dans un bandeau sous le dessin, à sa couleur la plus sombre, chacun légendé — le modèle ne les
  redessine pas.
- **Elle lit le compte rendu**, les notes, et trois contextes : celui de l'organisation
  (**L'organisation → Vocabulaire et corrections**), celui de l'utilisateur et celui du tag de la réunion.
- **Sans clé OpenAI**, ou infographie **Masquée**, l'interrupteur est grisé, et l'écran dit pourquoi.
- **Pas de droit à part** : les groupes qui peuvent **Générer des infographies** peuvent générer les
  deux.

L'éteindre plus tard retire le choix et le second bouton ; les images déjà dessinées restent visibles,
téléchargeables et supprimables.

### Choisir le moteur de rendu

La liste **Moteur de rendu** n'apparaît qu'une fois l'infographie illustrée allumée. Quatre modèles
d'image d'OpenAI, chacun avec le logo d'OpenAI en tête de ligne et le coût estimé d'une image :

| Moteur | Ce qu'il fait |
|---|---|
| **GPT Image 2.5 Flare** | Le palier rapide : des images de bonne qualité, vite. Le moteur par défaut |
| **GPT Image 2.6 Flare** | Le même palier rapide, dans la génération la plus récente |
| **GPT Image 2.5 Sunburst** | Le palier haut, pour un rendu plus détaillé ; plus lent à dessiner |
| **GPT Image 2.6 Sunburst** | Le palier haut de la génération la plus récente |

- **Le moteur en service** est coché et marqué « En service ». En choisir un autre vaut pour les images
  suivantes ; celles déjà dessinées ne changent pas.
- **Le coût affiché est une estimation**, la même pour les quatre : ils sont au même tarif, et le prix
  réel d'une image dépend de ce qu'elle contient. Comparez avec votre facture OpenAI.
- **Seul OpenAI est proposé.** Mistral dessine par une interface que sa propre documentation annonce en
  fin de vie, sans réglage du format ni prix publié ; Speechmatics et AssemblyAI ne traitent que la
  voix.
- **Pour les comparer**, redessinez l'infographie illustrée d'une même réunion après chaque changement.

## Qui peut s'en servir

L'infographie proposée, ce sont les groupes qui décident qui la génère : **Administration → Les
personnes → Groupes et crédit de temps**, interrupteur **Générer des infographies** de chaque groupe :
chacun a le droit de son groupe. En bas de la page **Infographies**, la ligne **Qui peut s'en servir** de
la carte **Ce qu'elles portent, et qui les génère** y mène par le lien **Groupes**. Voir
[Gérer les groupes](../utilisateurs/gerer-les-groupes.md).

## Six mises en page

L'IA choisit, pour chaque réunion, la mise en page qui montre le mieux ce qui en ressort : **Synthèse**,
**Décision**, **Feuille de route**, **Tableau de bord**, **Atelier** ou **Bilan**. Le template du compte
rendu l'oriente — une **Rétrospective** penche vers le **Bilan**, un **Brainstorming** vers l'**Atelier**
—, sans l'imposer. Une mise en page qui manquerait de matière — une feuille de route sans dates, un
tableau de bord sans chiffres — laisse la place à la **Synthèse**.

Toutes tiennent sur une page A4 et partagent le même cadre : le logo en haut à gauche, le titre, l'essentiel en grand sur la couleur
primaire, puis le corps de la mise en page, les actions et un pied de page avec les participants et la
prochaine étape.

## Son allure

Les logos et les deux couleurs viennent de **L'organisation → Identité** : voir
[Personnaliser l'apparence](../configuration/personnaliser-l-apparence.md). Rien à régler ici : en bas
de la page, la carte **Ce qu'elles portent, et qui les génère** dit si le **Logo de l'entreprise** est
renseigné — **À renseigner** quand il manque —, et son lien **Identité** mène à la page où le poser. Le
**logo de l'entreprise** ouvre chaque infographie, en haut à gauche ; le **logo de l'application**
la signe en pied de page, avec « myBrief ». Tant que le premier manque, le second prend sa place en
tête, et une pastille le signale sur **Identité**. Un changement de logo ou de couleur
s'applique aussi aux infographies déjà créées, à l'écran comme au téléchargement.

Le **Style graphique** a disparu de cette page : l'infographie en gabarit n'est pas dessinée par un
modèle d'image. Un style enregistré autrefois reste en mémoire mais ne s'applique plus — pas davantage à
l'infographie illustrée, dont la consigne tient en une phrase.

## Ce qu'il faut savoir

- **Chaque infographie en gabarit est un appel au modèle de texte**, facturé sur la clé OpenAI de
  l'organisation : pas d'image à dessiner, elle coûte peu et arrive vite. L'illustrée, elle, est une
  image dessinée.
- **Les infographies créées avant les mises en page** restent des images : elles s'affichent et se
  téléchargent comme avant. Les régénérer les fait passer à la nouvelle présentation.
- Les textes de l'infographie sont dans la langue de l'interface de la personne qui la demande.
