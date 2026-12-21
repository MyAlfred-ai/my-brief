---
title: Donner accès à un assistant
description: Relier un assistant IA à vos réunions — en l'autorisant depuis myBrief, ou avec un jeton — et lui retirer l'accès.
sidebar:
  order: 1
---

**Réglages → Accès MCP.** L'entrée n'apparaît que si votre administrateur a ouvert le serveur MCP.

Deux façons, selon l'assistant :

| L'assistant… | Comment |
|---|---|
| vous envoie sur myBrief pour vous connecter — MIA, les connecteurs de Claude et de ChatGPT | [Autoriser l'assistant](#autoriser-un-assistant-depuis-mybrief) : rien à copier |
| demande un jeton ou un en-tête `Authorization` — Claude Code, Cursor, VS Code… | [Lui donner un jeton](#donner-un-jeton) |

## Autoriser un assistant depuis myBrief

1. Dans **Réglages → Accès MCP**, copiez l'**Adresse du serveur**.
2. Dans l'assistant, ajoutez un connecteur MCP avec cette adresse, en choisissant la connexion par
   compte. Dans MIA, c'est la connexion **Chaque personne se connecte**, que votre administrateur
   MIA prépare ; vous reliez ensuite votre compte depuis les réglages de MIA.
3. L'assistant ouvre une page myBrief. Connectez-vous si myBrief vous le demande.
4. La page demande **Autoriser … à lire vos réunions ?** Vérifiez le nom de l'assistant, la ligne
   **Retour vers** — l'adresse où vous serez renvoyé — et le **Compte myBrief**.
5. Cliquez **Autoriser**. Vous revenez dans l'assistant, qui a accès à vos réunions.

**Refuser** vous renvoie à l'assistant sans lui donner d'accès.

N'autorisez que si vous venez vous-même de demander cette connexion depuis l'assistant : la page
reprend le nom que l'assistant se donne, et c'est la ligne **Retour vers** qui dit où il habite.

## Donner un jeton

1. Dans **Nouveau jeton**, donnez au jeton le nom de l'assistant qui s'en servira — « Claude Code »,
   « Cursor »… — puis **Créer le jeton**.
2. **Copiez ce jeton maintenant** : il ne sera plus jamais affiché. Le bouton **Copier** le met dans le
   presse-papiers.
3. Dans l'assistant, ajoutez un serveur MCP « HTTP » avec l'**Adresse du serveur** et l'en-tête
   `Authorization: Bearer` suivi de votre jeton.
4. Revenez dans myBrief et cliquez **J'ai copié le jeton**.

**Avec Claude Code**, la carte **Adresse du serveur** donne la commande toute prête : tant que le jeton
est affiché, elle le contient déjà. Collez-la dans un terminal.

## Résultat

L'assistant apparaît dans **Assistants ayant accès** : un jeton avec son aperçu, un assistant
autorisé avec le badge **OAuth** et « Relié par OAuth — retour vers … ». Chaque ligne donne la date
de création, l'échéance et, dès que l'assistant s'en sert, « Dernier appel le … par … ».

Demandez par exemple à l'assistant : « Liste mes tags MyBrief », puis « Cherche dans mes réunions ce qui
a été dit sur le budget ».

## Retirer l'accès

Dans **Assistants ayant accès**, **Révoquer** sur la ligne de l'assistant, puis confirmez.
L'assistant perd l'accès à vos réunions dès son appel suivant ; les autres ne changent pas. Un
assistant autorisé devra de nouveau vous demander l'autorisation.

## Cas particuliers

- **Un jeton perdu ne se retrouve pas** : myBrief ne le conserve pas en clair. Révoquez-le et créez-en
  un autre.
- **Dix jetons au plus.** Au-delà, la carte **Nouveau jeton** l'indique : révoquez-en un d'abord. Les
  assistants autorisés ne comptent pas dans ces dix.
- **Autoriser de nouveau le même assistant** remplace son accès précédent : il n'apparaît qu'une fois.
- **Un accès a une échéance**, fixée par votre administrateur ; elle est écrite sur sa ligne. Un jeton
  expiré porte le badge **Expiré** : créez-en un nouveau. Un assistant autorisé vous renvoie sur la
  page d'autorisation.
- **Serveur fermé par votre administrateur** : la page le dit, ne propose plus de créer de jeton, mais
  vous pouvez toujours révoquer. Les accès reprennent du service à la réouverture.
- **Comptes rendus ou transcriptions non ouverts** par votre administrateur : la carte **Ce que
  l'assistant peut lire** et la page d'autorisation ne les mentionnent pas, et l'assistant ne peut
  pas les lire.
- **Connexion par le bouton d'authentification unique de votre organisation** : vous revenez
  directement sur la page d'autorisation, à condition de vous connecter dans les dix minutes.

## En cas de problème

| Ce qui arrive | Quoi faire |
|---|---|
| L'assistant dit que l'accès est refusé | Le jeton est révoqué, expiré, ou mal collé : créez-en un nouveau et remplacez-le dans l'assistant. Pour un assistant autorisé, reliez-le de nouveau. |
| L'assistant dit que le service est fermé | Votre administrateur a fermé le serveur MCP : voyez avec lui. |
| « Cette demande ne vient d'aucun assistant connu de MyBrief, ou elle est trop ancienne. » | Relancez la connexion depuis l'assistant. |
| « L'adresse de retour de cette demande n'est pas celle que l'assistant a déclarée… » | N'insistez pas : la demande ne vient peut-être pas de votre assistant. Relancez-la depuis l'assistant. |
| « Par sécurité, cette page ne s'ouvre pas à l'intérieur d'une autre. » | Ouvrez l'adresse directement dans un onglet du navigateur. |
| « Nombre maximum de jetons atteint : révoquez-en un d'abord. » | Révoquez un jeton dont vous ne vous servez plus. |
| L'entrée **Accès MCP** n'apparaît pas | Le serveur MCP n'est pas ouvert sur votre instance : voyez avec votre administrateur. |
