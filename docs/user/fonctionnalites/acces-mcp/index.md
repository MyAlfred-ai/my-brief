---
title: Vos réunions dans un assistant IA
description: Laisser un assistant IA — MIA, Claude, ChatGPT… — retrouver, lire et rechercher vos réunions, sans rien pouvoir y modifier.
sidebar:
  order: 16
---

Un assistant IA peut consulter vos réunions myBrief : les retrouver, lire leurs comptes rendus, et
chercher ce qui a été dit. Il s'y branche par le protocole **MCP** : vous l'**autorisez** depuis
myBrief, ou vous lui donnez un **jeton**, et vous pouvez lui reprendre cet accès à tout moment.

## À quoi ça sert

À poser ses questions là où l'on travaille déjà : « Qu'a-t-on décidé avec le client Dupont le mois
dernier ? », « Retrouve la réunion où l'on a parlé du budget 2027 », « Résume les trois dernières
réunions du projet Alpha ». L'assistant cherche dans vos réunions, lit celles qui comptent, et répond
en citant ce qui a été dit.

## Comment ça marche

**Chaque assistant reçoit son propre accès.** Soit l'assistant vous envoie sur une page myBrief où
vous l'**autorisez** — MIA, les connecteurs de Claude et de ChatGPT —, soit vous créez un **jeton**
dans **Réglages → Accès MCP** et le lui donnez. Dans les deux cas, l'accès ne lit **que vos
réunions** : jamais celles d'un collègue, même si l'assistant le lui demandait.

**L'assistant lit, il ne touche à rien.** Il ne peut ni modifier, ni envoyer, ni supprimer une réunion,
un tag ou un compte rendu.

**Ce qu'il peut lire**, selon ce que votre administrateur a ouvert :

| | |
|---|---|
| **Toujours** | Vos réunions — titre, date, durée, tag —, vos tags et leur contexte |
| **Si votre administrateur l'a ouvert** | Les comptes rendus, les notes et les actions |
| **Si votre administrateur l'a ouvert** | Les transcriptions, et la recherche dans ce qui a été dit |

**Ce que vous voyez de son côté.** Pour chaque assistant : son nom, la date de l'accès, son échéance,
et son **dernier appel**, avec le nom de l'assistant qui s'en est servi.

```mermaid
flowchart LR
  %% animer
  accTitle: Comment un assistant lit vos réunions
  accDescr: Vous autorisez l'assistant depuis myBrief, ou vous lui donnez un jeton créé dans Réglages, Accès MCP. L'assistant interroge myBrief avec cet accès ; myBrief ne lui montre que vos réunions, en lecture seule.
  V["Vous autorisez l'assistant<br>ou lui donnez un jeton"] --> A["L'assistant<br>MIA, Claude, ChatGPT…"]
  A -- "adresse + accès" --> M["myBrief"]
  M -- "vos réunions seulement<br>en lecture" --> A
```

## Les façons de s'en servir

| Vous voulez… | Page |
|---|---|
| Autoriser un assistant qui vous envoie sur myBrief | [Donner accès à un assistant](donner-acces-a-un-assistant.md#autoriser-un-assistant-depuis-mybrief) |
| Donner un jeton à un assistant | [Donner accès à un assistant](donner-acces-a-un-assistant.md#donner-un-jeton) |
| Couper l'accès d'un assistant | [Donner accès à un assistant](donner-acces-a-un-assistant.md#retirer-laccès) |

## Ce que vous pouvez régler

Dans **Réglages → Accès MCP** : vos jetons — en créer, jusqu'à dix — et les assistants que vous avez
autorisés ; révoquer les uns comme les autres. L'entrée n'apparaît que si votre administrateur a
ouvert le serveur MCP, ou si vous gardez un accès à révoquer.

## Exemples

**Préparer une réunion.** Avant de revoir le client Dupont, demandez à votre assistant : « Qu'a-t-on
promis au client Dupont lors des dernières réunions ? » Il cherche dans les réunions du tag, lit les
comptes rendus et liste les engagements.

**Retrouver une phrase.** « Dans quelle réunion a-t-on parlé du retard de livraison ? » :
l'assistant cherche dans les transcriptions et vous donne la réunion, la date et l'extrait.

**Un assistant de moins.** Vous n'utilisez plus Claude Desktop : révoquez son accès, les autres
assistants gardent le leur.

## Voir aussi

- [Mes réunions](../historique/index.md) — les mêmes réunions, dans myBrief
- [Les tags](../tags/index.md) — le rangement que l'assistant suit
- [Les résumés](../resumes/index.md) — ce que l'assistant lit d'une réunion
