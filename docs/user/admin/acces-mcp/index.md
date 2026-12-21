---
title: Le serveur MCP
description: Ouvrir les réunions de chacun aux assistants IA — MIA, Claude, ChatGPT… —, choisir ce qu'ils lisent, et révoquer leurs accès.
sidebar:
  order: 10
---

La page **Administration → Après la réunion → Serveur MCP** ouvre ou ferme le serveur MCP de myBrief : le
service par lequel un assistant IA retrouve, lit et recherche les réunions d'un utilisateur. Vous y
choisissez ce que les assistants peuvent lire, la durée de vie des accès, et vous voyez tous les accès
donnés — jetons et assistants autorisés.

## À quoi ça sert

À ce que chacun interroge ses réunions depuis l'assistant qu'il utilise déjà — MIA, Claude, Cursor… —
au lieu de les rouvrir une à une : « Qu'a-t-on décidé avec le client Dupont ? », « Dans quelle réunion
a-t-on parlé du budget ? ».

## Comment ça marche

**Le serveur est fermé à l'installation.** Tant qu'il l'est, il refuse tout appel : personne ne peut
créer de jeton ni autoriser un assistant, et l'entrée **Accès MCP** n'apparaît pas dans les réglages des
utilisateurs.

**Chaque utilisateur donne lui-même l'accès**, de deux façons :

- **il autorise l'assistant depuis myBrief** : l'assistant — MIA, un connecteur de Claude ou de
  ChatGPT — l'envoie sur une page myBrief qui demande « Autoriser … à lire vos réunions ? ». Il s'y
  connecte avec son propre compte et clique **Autoriser**. Aucun jeton à copier ;
- **il crée un jeton** dans **Réglages → Accès MCP**, pour les assistants qui demandent un en-tête
  `Authorization` — Claude Code, Cursor… —, un par assistant, dix au plus.

Un accès ne lit **que les réunions de la personne qui l'a donné** : vous ne pouvez pas en donner pour
quelqu'un d'autre, et un assistant ne peut pas demander les réunions d'un collègue. Un compte désactivé
perd ses accès sur-le-champ.

**Les assistants lisent, ils ne modifient rien** : aucune réunion, aucun tag, aucun compte rendu ne
peut être changé, envoyé ou supprimé par ce biais.

**Ce que les assistants peuvent lire :**

| Contenu | Réglage |
|---|---|
| Titres, dates, durées et tags des réunions, contexte des tags | Toujours lisibles |
| Comptes rendus, notes et actions | **Comptes rendus, notes et actions** |
| Transcriptions, et la recherche dans ce qui a été dit | **Transcriptions** |

Sous ces réglages, la carte nomme les **outils** effectivement proposés aux assistants, d'après ce qui
est enregistré : « lister les tags », « rechercher dans les réunions », « lire une transcription »…

**Les jetons ne sont conservés que sous une forme illisible** : ni vous ni personne ne peut les
retrouver. Vous voyez leur nom, leur propriétaire, leur début — `mbf_AbCd…wxyz` —, leurs dates, et le
nom de l'assistant qui s'en est servi en dernier. Un assistant autorisé porte le badge **OAuth** et
l'adresse où il renvoie l'utilisateur, à la place du début du jeton. **Vous ne voyez pas ce que
l'assistant a lu.**

## Configurer

| Réglage | Où | Effet |
|---|---|---|
| **Ouvrir le serveur MCP** | Service | Ouvre ou ferme le service pour toute l'instance. Fermé, les jetons sont gardés et reprennent du service à la réouverture |
| **Adresse du serveur** | Service | L'adresse à donner aux assistants ; **Copier** la met dans le presse-papiers |
| **Comptes rendus, notes et actions** | Ce que les assistants peuvent lire | Ce qui a été écrit pendant et après la réunion |
| **Transcriptions** | Ce que les assistants peuvent lire | Le mot à mot, le contenu le plus sensible. Fermé, la recherche ne porte plus que sur les titres et les comptes rendus |
| **Durée de vie** | Durée de vie des accès | 30 jours, 90 jours, 6 mois, 1 an ou Sans limite. S'applique aux jetons créés et aux assistants autorisés ensuite ; les autres gardent leur échéance. À l'échéance, un assistant autorisé redemande l'autorisation |
| **Révoquer** | Accès par jeton et OAuth | Coupe un accès, après confirmation, dès l'appel suivant de l'assistant |

Les quatre premiers réglages s'enregistrent par la barre du bas : « Modifications non enregistrées »,
**Annuler**, **Enregistrer**. **Révoquer** agit immédiatement, sans toucher aux réglages en cours.

## Exemples de configuration

**Pour commencer.** Ouvrez le serveur, gardez les comptes rendus, fermez les transcriptions, durée de
vie **90 jours** : les assistants retrouvent les réunions et leurs décisions, sans le mot à mot.

**Une équipe qui cherche « qui a dit quoi ».** Ouvrez aussi les **Transcriptions** : l'assistant
retrouve une phrase précise et la réunion où elle a été prononcée.

**Un poste perdu.** Un collègue a laissé un ordinateur portable avec Claude Desktop branché : dans
**Accès par jeton et OAuth**, révoquez son jeton — il en créera un nouveau.

**MIA pour toute l'organisation.** Dans l'administration de MIA, ajoutez un connecteur MCP avec
l'**Adresse du serveur** et la connexion **Chaque personne se connecte** : MIA s'enregistre seule
auprès de myBrief. Chacun relie ensuite son compte depuis MIA, autorise l'accès sur la page myBrief, et
MIA ne lit que ses réunions.

## Vérifier que tout fonctionne

1. Activez **Ouvrir le serveur MCP** et **Enregistrez** : le badge passe à **Ouvert**.
2. Avec votre compte, branchez un assistant : autorisez-le depuis la page où il vous envoie, ou créez
   un jeton dans **Réglages → Accès MCP** — par exemple pour Claude Code, avec la commande proposée sur
   la page.
3. Demandez à l'assistant de lister vos tags, puis rouvrez la page : sa ligne, dans **Accès par jeton
   et OAuth**, indique « Dernier appel le … par … ».

## Voir aussi

- [Vos réunions dans un assistant IA, côté utilisateur](../../fonctionnalites/acces-mcp/index.md)
- [Donner accès à un assistant](../../fonctionnalites/acces-mcp/donner-acces-a-un-assistant.md)
