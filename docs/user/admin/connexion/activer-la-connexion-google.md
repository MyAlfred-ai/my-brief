---
title: Activer la connexion Google
description: Créer l'identifiant OAuth dans Google Cloud, le reporter dans myBrief, et ouvrir Continuer avec Google et les comptes Google reliés.
sidebar:
  order: 2
---

**Administration → Les personnes → Connexion**, carte **Page de connexion** : cliquez la pastille
**Google**. Son détail, **Connexion avec Google**, se déplie.

## Avant de commencer

Un accès à la **console Google Cloud** de votre organisation, avec le droit de créer des identifiants.

## Côté Google Cloud

1. Créez un identifiant **OAuth**, de type **Application Web**.
2. Dans **URI de redirection autorisés**, collez **les deux adresses** affichées par myBrief, telles
   quelles :
   - **URI de redirection autorisée** — pour la connexion ;
   - **URI de redirection (envoi par mail)** — pour relier les comptes Gmail et Drive des utilisateurs.
     Sans elle, relier un compte échoue avec l'erreur « redirect_uri_mismatch ».
3. **Activez Gmail API et Google Drive API** dans le projet.
4. Choisissez l'audience **Interne** : sans elle, Google exige un examen de l'application, ou fait
   expirer les comptes reliés au bout de 7 jours.
5. Notez l'**ID client** et le **secret client**.

Les autorisations exactes, l'audience et les réglages de la console d'administration Google qui
peuvent bloquer les comptes reliés :
[Autoriser myBrief dans Google Workspace](autoriser-mybrief-dans-google-workspace.md).

## Côté myBrief

1. Collez l'**ID client** et le **Secret client**. Le secret n'est jamais réaffiché ; laissé vide ensuite,
   il est conservé.
2. Basculez **Proposer sur la page de connexion** pour afficher **Continuer avec Google**.
3. Cliquez **Enregistrer**, en bas de la page.
4. Cliquez **Tester**, en bas du détail de Google.

## Ouvrir myBrief depuis votre portail, sans écran de connexion

Si vos équipes ouvrent déjà votre portail ou votre intranet avec leur compte Google, le lien vers
myBrief peut les faire entrer directement.

1. Vérifiez que **Google** est **Affiché** sur la page de connexion, et que **Tester** réussit.
2. Dans votre portail, ajoutez `?sso=google` à la fin de l'adresse de myBrief.

Une personne qui clique ce lien sans être connectée à myBrief passe par Google sans rien voir, et
arrive dans l'application. Si elle y est déjà connectée, rien ne change.

- **Google peut encore afficher un écran** : le choix du compte quand plusieurs comptes Google sont
  ouverts dans le navigateur, et l'autorisation de myBrief la toute première fois.
- **Un refus ramène à la page de connexion**, avec son message — domaine non autorisé, compte
  désactivé. Rien ne repart tout seul.
- **Après Se déconnecter**, la page de connexion s'affiche et y reste. Un nouveau clic sur le lien du
  portail fait entrer de nouveau, sans page de connexion : la session Google, elle, est toujours
  ouverte.
- **Les autres adresses ne changent pas** : sans `?sso=google`, la page de connexion s'affiche, et
  **Continuer avec Google** laisse choisir son compte.
- **Google seulement** : ce lien n'a aucun effet sur **Continuer avec Microsoft** ni sur le **SSO
  historique**.

## Ce qu'il faut savoir

- **Les mêmes identifiants** servent aux comptes Google reliés — envoi par Gmail, dépôt dans le Drive —,
  même si vous n'activez pas la connexion par Google.
- **Qui obtient un compte** : les adresses des **Domaines autorisés** — voir
  [Restreindre aux domaines autorisés](restreindre-aux-domaines-autorises.md). Google exige une adresse
  vérifiée.
- Pour que les utilisateurs déposent dans leur Drive, choisissez aussi **Google (Gmail + Drive)** comme
  fournisseur — voir [Choisir le compte relié](../actions/choisir-le-compte-relie.md).

## En cas de problème

| Ce qui arrive | Quoi faire |
|---|---|
| « Renseignez l'ID client et le secret avant d'activer la connexion Google. », sous les pastilles | Complétez les deux champs. |
| Google répond « redirect_uri_mismatch » | Une URI de redirection manque dans la console, ou diffère d'un caractère : recopiez-la depuis myBrief. |
| Relier un compte échoue alors que la connexion marche | La seconde URI ou Gmail API manquent, ou la console d'administration bloque myBrief : voir [Autoriser myBrief dans Google Workspace](autoriser-mybrief-dans-google-workspace.md). |
| L'envoi marche, le dépôt dans le Drive échoue | Google Drive API n'est pas activée dans le projet. |
| « La connexion Google n'est pas configurée sur ce serveur. » chez un utilisateur | Les identifiants ne sont pas enregistrés, ou la connexion n'est pas activée. |
| Le lien du portail affiche quand même la page de connexion | **Google** n'est pas **Affiché**, ou l'adresse ne se termine pas par `?sso=google`. |
