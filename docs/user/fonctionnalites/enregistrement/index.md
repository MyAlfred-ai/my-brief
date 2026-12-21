---
title: L'enregistrement d'une réunion
description: Capter une réunion autour d'une table ou en visio, sur ordinateur ou sur téléphone — ou partir d'un fichier audio déjà enregistré.
sidebar:
  order: 2
---

**Enregistrer une réunion**, c'est laisser myBrief l'écouter : il capte le son, l'écrit au fil de la
parole, repère les actions et prépare le compte rendu. Tout commence par le grand bouton **Démarrer**,
au centre de l'accueil.

## À quoi ça sert

À suivre la réunion au lieu de la noter. Pendant que vous parlez, la transcription s'écrit à l'écran ;
à la fin, le compte rendu est à un clic.

## Comment ça marche

**Deux sources de son.**

| Source | Ce qu'elle capte | Étiquette dans la transcription |
|---|---|---|
| **Le micro** | Votre voix, et celle des personnes présentes dans la pièce | Votre nom |
| **Le son de l'ordinateur** — en visio | La voix de vos interlocuteurs à distance, le son d'une application | **Visio**, ou le nom que vous leur donnez |

Autour d'une table, le micro suffit. En visio, vos interlocuteurs sortent par vos haut-parleurs ou votre
casque : aucun micro ne les reprend proprement. myBrief vous demande donc de partager votre écran —
non pour l'image, mais pour l'audio qui l'accompagne. Seuls **Chrome et Edge, sur un ordinateur**,
savent le faire. **Firefox et Safari** y arrivent avec un périphérique audio virtuel, installé une
fois sur l'ordinateur : myBrief l'ouvre alors en plus du micro, sans partage d'écran.

**L'accueil.** Quand aucune réunion n'est ouverte, myBrief affiche « Bonjour » suivi de votre prénom,
et le grand bouton **Démarrer**. Sur ordinateur, dans un navigateur qui sait capter le son d'une visio
— Chrome ou Edge, ou Firefox et Safari une fois le son de l'ordinateur réglé —, un choix **Sur place** /
**En visio** se tient dessous ; myBrief s'en souvient sur cet appareil. Sur téléphone, pas de choix :
le micro seul. À droite du choix, l'icône des réglages — « Options de la réunion » — ouvre **Avant de
démarrer** : le tag, le micro et, si votre compte a l'Aide IA, **Alfred**. Rien n'y est obligatoire.

**Le déroulé.** Au clic sur **Démarrer**, le navigateur demande l'accès au micro ; le bouton affiche
« Ouverture du micro… » pendant ce temps. Avec **En visio**, dans Chrome ou Edge, la fenêtre
**Partager la visio** ouvre ensuite le partage d'écran. L'écran d'enregistrement s'affiche alors. En
haut, l'en-tête de la réunion : une pastille rouge et la durée qui avance — « 00:03 » —, le titre de
la réunion, ou « Enregistrement en cours… » tant qu'elle n'en a pas, son tag et, sur ordinateur, les
boutons **Actions** et **Notes**. Dessous, la transcription s'écrit ligne après ligne. La réunion
apparaît aussitôt dans **Mes réunions**, « En cours ».

**Nouvelle réunion**, en haut de la colonne de gauche — le **+** de la barre du haut sur téléphone —,
vide l'écran et démarre aussitôt, sans le choix de l'accueil : sur ordinateur, là où ce choix serait
proposé, elle pose la question **Quel type de réunion ?** — **Réunion en présentiel**, **Réunion avec
visio** ou **Annuler**.

**Le consentement des participants.** Enregistrer une réunion suppose l'accord de chacun : c'est à
vous, qui la lancez, de le demander avant de démarrer. L'accueil le rappelle sous **Démarrer** : « Tous
les participants doivent accepter l’enregistrement. » Les fenêtres **Quel type de réunion ?** et
**Partager la visio** le rappellent sous leur titre — **Consentement obligatoire**.

**Pas de séparation automatique des voix.** myBrief distingue deux sources, pas les personnes : tout ce
que capte votre micro vous est attribué, et tous vos interlocuteurs à distance partagent l'étiquette
**Visio**, que vous pouvez renommer — voir [Nommer les participants](../transcription/nommer-les-participants.md).

**La langue.** La transcription se fait dans la langue de l'interface, français ou anglais : une réunion
en anglais s'enregistre avec l'interface en anglais — voir
[Changer la langue](../configuration/changer-la-langue.md).

**Le son ne reste pas chez myBrief.** Il part de votre navigateur vers le service de transcription
(OpenAI) et n'est pas conservé sur le serveur. À la fin, **Télécharger l'audio** en garde une copie
sur votre appareil, tant que vous ne rechargez pas la page.

```mermaid
flowchart TB
  %% animer
  accTitle: Le trajet du son, jusqu'à la transcription
  accDescr: Le micro capte votre voix et celle des personnes présentes ; le son de l'ordinateur, par le partage d'écran dans Chrome ou Edge ou par un périphérique audio virtuel dans Firefox et Safari, capte vos interlocuteurs en visio. Le son part de votre navigateur vers le service de transcription, OpenAI, sans être conservé sur le serveur. Le texte revient dans la transcription : les lignes du micro portent votre nom, celles du son de l'ordinateur l'étiquette Visio.
  M["Le micro<br>vous, et la pièce"] --> NAV["Votre navigateur"]
  V["Le son de l'ordinateur<br>la visio"] --> NAV
  NAV -- "le son, jamais gardé<br>sur le serveur" --> O@{ icon: "marque:openai", label: "Le service<br>de transcription<br>OpenAI" }
  O -- "le texte" --> T@{ icon: "concept:transcription", label: "La transcription<br>votre nom, ou « Visio »" }
```

**Vos minutes de réunion.** Si votre organisation a fixé un quota à votre groupe, votre avatar, en bas
de la colonne de gauche — en haut à droite sur téléphone —, l'écrit : une étiquette sous le rond donne
le temps qu'il vous reste ce mois-ci, « 3 h 19 » ou « 45 min », et un anneau l'entoure. La ligne sous
votre nom le dit en toutes lettres : « 3 h 19 restantes ». L'anneau se vide au fil du mois, l'étiquette
et lui descendent en direct pendant une réunion, et leur couleur suit ce qui reste : vert, ambre sous la
moitié, orange sous un cinquième. Cliquez votre avatar ou votre nom : [Usage & crédits](../statistiques/index.md)
détaille le crédit et votre rythme ; sur téléphone, l'avatar ouvre la carte du compte, dont le bloc
**Ce mois-ci** le résume, et **Voir le détail** y mène. Quota atteint, l'étiquette affiche « 0 min »
sur fond rouge, l'anneau passe au rouge, **Démarrer** affiche **Quota atteint**, et un message donne la date du
renouvellement, le 1er du mois suivant. Une réunion commencée n'est jamais coupée : si vos minutes
s'épuisent pendant qu'elle tourne, un message vous prévient et reste affiché jusqu'à ce que vous le
fermiez, et l'enregistrement comme la transcription continuent jusqu'à ce que vous l'arrêtiez. Supprimer une réunion
ne rend pas ses minutes : elles restent décomptées jusqu'au renouvellement. Sans quota, ni étiquette ni
anneau : la ligne sous votre nom donne votre adresse.

**Les limites.**

- Une connexion à Internet est nécessaire sur ordinateur ; seule l'application Android enregistre hors
  ligne.
- Au bout de trois heures, myBrief vous demande si la réunion continue ; au bout de huit heures,
  il arrête l'enregistrement — voir [La pause et la fin d'une réunion](../pause-et-fin/index.md).
- Un fichier importé fait 25 Mo au plus.

## Les façons de s'en servir

| Vous voulez… | Page |
|---|---|
| Enregistrer une réunion autour d'une table | [Enregistrer une réunion](enregistrer-une-reunion.md) |
| Entendre aussi vos interlocuteurs de Teams, Meet ou Zoom | [Enregistrer une réunion en visio](enregistrer-une-reunion-en-visio.md) |
| La même chose dans Firefox ou Safari | [Enregistrer une visio dans Firefox ou Safari](enregistrer-une-visio-dans-firefox-ou-safari.md) |
| Lancer une réunion d'un clic, où que vous soyez dans Chrome | [Démarrer une réunion depuis l'extension Chrome](demarrer-depuis-l-extension-chrome.md) |
| Enregistrer avec votre téléphone | [Enregistrer sur son téléphone](enregistrer-sur-son-telephone.md) |
| Transformer un enregistrement existant en compte rendu | [Importer un audio](importer-un-audio.md) |

## Ce que vous pouvez régler

- **Le micro**, appareil par appareil : **Réglages → Micro et son** — voir
  [Choisir son micro](../configuration/choisir-son-micro.md).
- **Le son de l'ordinateur**, dans Firefox et Safari : au même endroit, carte **Son de
  l'ordinateur** — voir
  [Enregistrer une visio dans Firefox ou Safari](enregistrer-une-visio-dans-firefox-ou-safari.md).
- **Le type de réunion**, sur ordinateur : **Sur place** ou **En visio**, sous **Démarrer**, gardé sur
  cet appareil. **En visio** partage l'écran pour entendre vos interlocuteurs (dans Firefox et Safari,
  il ouvre le son de l'ordinateur), **Sur place** s'en tient au micro. **Nouvelle réunion** pose la
  question à chaque démarrage : **Réunion avec visio**, **Réunion en présentiel**, ou **Annuler** pour
  renoncer.
- **Avant de démarrer**, depuis l'accueil, pour la réunion qui va commencer : son **Tag**, le **Micro**
  et, si votre compte a l'Aide IA, **Alfred**. **Autres réglages** ouvre **Réglages → Pendant la
  réunion**.
- **La langue** de l'interface, qui est celle de la transcription.

Votre administrateur choisit le modèle de transcription utilisé en direct.

## Exemples

**Le point d'équipe en salle.** Ordinateur au milieu de la table, **Sur place**, **Démarrer**. Tout le
monde est capté par le micro, sous votre nom ; le bouton **Actions** compte les actions au fil de la
discussion.

**Un rendez-vous client sur Teams.** Vous rejoignez la réunion dans un onglet de Chrome, puis **En
visio**, **Démarrer**, **Choisir l’onglet de la visio**, **Onglet**, la case de l'audio cochée,
**Partager**. Les répliques du client arrivent avec l'étiquette **Visio**, que vous renommez à son nom.

**Un salon, sans réseau.** Avec l'application Android, vous enregistrez hors ligne ; la transcription
rattrape son retard dès que le téléphone retrouve le réseau.

**Un entretien enregistré sur dictaphone.** Vous importez le fichier depuis **Réglages → Importer un audio**,
puis vous générez le compte rendu.

## Voir aussi

- [La pause et la fin d'une réunion](../pause-et-fin/index.md) — suspendre, terminer, reprendre après
  une coupure
- [La transcription](../transcription/index.md) — ce qui s'écrit pendant l'enregistrement
- [La prise de notes](../notes/index.md) et [La détection d'actions](../detection-d-actions/index.md) —
  les boutons **Notes** et **Actions**, pendant la réunion et après
