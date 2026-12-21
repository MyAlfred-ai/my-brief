---
title: Régler l'Aide IA
description: Choisir comment l'Aide IA démarre, quels sons l'annoncent et si elle lit à voix haute — pour toutes vos réunions, puis la faire taire d'un geste pendant l'une d'elles.
sidebar:
  order: 1
---

L'écran **Aide IA** des réglages décide de ce que fait l'Aide IA dans **toutes** vos réunions : comment
elle démarre, ce qui s'entend, et si elle parle. Pendant une réunion, tout se change pour elle seule,
sans toucher à ces réglages.

Il est dans **Réglages → Aide IA**, sous l'intertitre **Pendant la réunion** : vous le reconnaissez à sa
sonnette — celle de l'Aide IA pendant une réunion. Il n'apparaît que si votre groupe a droit à
l'Aide IA.

## À quoi ça sert

À ne pas régler la même chose à chaque réunion : couper un domaine qui ne vous sert jamais, garder le
silence sur les idées, ou l'entendre lire ses réponses quand vous animez debout, loin de l'écran.

## Comment ça marche

Ouvrez **Réglages**, en bas de la colonne de gauche, puis **Aide IA**. L'écran porte trois cartes et un
seul bouton **Enregistrer** ; **Annuler les changements** revient à ce qui était enregistré. Dans la
carte **Voix**, le choix du moteur et de la voix est replié sous **Réglages avancés**.

**Au démarrage d'une réunion.** **Aide IA allumée**, puis un interrupteur par domaine — ceux que votre
groupe peut utiliser. Éteinte, vos réunions démarrent sans elle : l'interrupteur
en tête de son panneau l'allume en un clic. Sans réglage de votre part, tout est allumé. Pour une seule réunion, l'interrupteur
**Alfred** d'**Avant de démarrer**, sur l'accueil, change ce départ sans toucher à ces réglages.

**Sons.** Un son par sens, chacun avec son interrupteur et son bouton **Écouter** :

| Son | Ce qu'il annonce |
|---|---|
| **Alertes** — trois notes montantes | Une contradiction, un rappel, des points oubliés en fin de réunion |
| **Idées** — un coup de sonnette de comptoir | Une piste qu'elle propose d'elle-même |
| **Gestes faits** — deux notes brèves | Elle a compris ce que vous lui avez demandé, et c'est fait |
| **Fin du minuteur** — une courte mélodie | Le minuteur que vous lui avez demandé est arrivé à zéro |

**Voix.** **Lire à voix haute** la fait parler. Choisissez **Ce qu'elle lit** — **Ses réponses**,
**Ses alertes et rappels**, **Ses idées** —, puis le **Moteur** :

| Moteur | Ce qu'il faut savoir |
|---|---|
| **Votre navigateur** | Gratuit, sur votre appareil : rien ne sort. Les voix sont celles de votre système |
| **OpenAI** | Voix naturelles, facturées sur la clé de votre organisation. OpenAI arrête ces modèles le 6 janvier 2027 |
| **Mistral** | Voxtral, facturé sur la clé Mistral de votre organisation |

OpenAI et Mistral n'apparaissent que si votre administrateur a renseigné leur clé, et seulement après
un essai réussi : myBrief essaie chaque modèle avant de vous le proposer. Choisissez ensuite le
**Modèle** et la **Voix**, puis **Écouter** : elle se présente avec la voix choisie. **Voix
essayée.** confirme qu'elle a été lue jusqu'au bout. Une voix d'une autre langue reste proposée, sous
**Autres langues**.

Vos sons et votre voix s'appliquent dès l'enregistrement, y compris à la réunion en cours. Le
démarrage, lui, vaut pour la réunion suivante.

**Pendant une réunion, couper le son.** Dans son panneau, onglet **Réglages**, la ligne **Sons et
voix** coupe d'un geste ses sons **et** sa voix, pour cette réunion seulement. Un second clic les
rétablit, avec deux notes brèves. La voix se tait aussi quand vous fermez sa fenêtre, ou d'un
« Alfred, ferme ». Au bas du même onglet, **Démarrage, sons et voix pour toutes vos réunions →** mène
à cet écran.

**Quand le navigateur bloque le son.** Chrome ne laisse une page jouer un son qu'après un premier clic
ou une première touche dans cette page. Une réunion démarrée sans toucher l'onglet — depuis
l'extension Chrome, par exemple — reste donc muette tant que personne n'y a cliqué. La ligne **Sons et
voix** le signale : **Le navigateur bloque le son — cliquez pour l'activer**. N'importe quel clic
dans la page suffit, et vaut pour toute la réunion.

**Défauts connus.** Un son coupé pendant une réunion se rétablit si la page est rechargée. Au
haut-parleur, le micro peut entendre sa voix : l'Aide IA ne relit pas ce qu'elle vient de dire, mais
la phrase peut apparaître dans la transcription. Un casque l'évite.

## Exemples

**Animer debout.** Cochez **Lire à voix haute** et **Ses réponses** : « Alfred, rappelle-moi la date
de livraison ? » — la réponse s'affiche et se lit.

**Des idées sans bruit.** Coupez le son **Idées** : elles arrivent toujours, en silence. Les alertes
gardent leur carillon.

**Un entretien où l'IA doit se taire.** Un clic sur **Sons et voix**, dans les **Réglages** de son panneau : plus aucun son ni voix
jusqu'à la fin de cette réunion. La suivante reprend vos réglages.

## Voir aussi

- [L'Aide IA en réunion](index.md) — ce qu'elle fait, et comment lui parler
- [Réglages](../configuration/index.md) — vos autres réglages personnels
