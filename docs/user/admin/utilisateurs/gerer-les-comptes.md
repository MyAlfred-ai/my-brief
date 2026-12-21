---
title: Gérer les comptes
description: Créer un compte, changer son nom ou son rôle, en faire un compte de démonstration, le désactiver et le réactiver.
sidebar:
  order: 1
---

**Administration → Les personnes → Comptes.**

## Créer un compte

1. Cliquez **Nouvel utilisateur**, à côté de la recherche — sur téléphone, le bouton n'affiche que son
   icône.
2. Renseignez :
   - **Adresse email** — elle ne se modifie plus ensuite ;
   - **Nom affiché** — facultatif ; vide, myBrief prend le début de l'adresse ;
   - **Rôle** : **Utilisateur** ou **Administrateur** ;
   - **Groupe** : le groupe par défaut est choisi, celui des administrateurs si vous avez choisi le
     rôle **Administrateur** ; un compte n'a qu'un groupe — voir
     [Gérer les groupes](gerer-les-groupes.md) ;
   - **Mot de passe initial** — vide, myBrief en génère un ;
   - **Demander le changement de mot de passe à la première connexion** — cochée par défaut : laissez-la.
3. Cliquez **Enregistrer**.

Si le mot de passe a été généré, la fenêtre **Mot de passe à transmettre** l'affiche : « Notez-le
maintenant : il ne sera plus affiché. » **Copier**, puis transmettez-le à la personne par un canal sûr,
avec l'adresse de myBrief. Aucun mail ne lui est envoyé.

Un compte qui entre par Google ou Microsoft avec un domaine autorisé n'a pas besoin d'être créé : il se
crée à la première connexion.

## Modifier

Cliquez la ligne du compte : sa fiche s'ouvre. Modifiez le **Nom affiché**, le **Rôle**, le
**Groupe** ou **Compte désactivé**, et **Enregistrer**. Changer le rôle ferme les sessions de la
personne : elle se reconnecte avec ses nouveaux droits. Changer son groupe ne la déconnecte pas.

**Le rôle déplace le groupe.** Passer un compte en **Administrateur** le met dans le groupe des
administrateurs, illimité au départ ; le repasser en **Utilisateur** le renvoie dans le groupe par
défaut. La fiche le montre dès que vous changez le rôle, et vous pouvez choisir un autre groupe avant
d'enregistrer.

Pour retrouver les comptes d'un groupe, le filtre **Tous les groupes**, à côté de la recherche, se
règle sur un groupe.

## Compte de démonstration

Pour faire essayer myBrief à quelqu'un sans lui ouvrir un quota qui se renouvelle chaque mois, cochez
**Compte de démonstration** dans sa fiche, à la création ou plus tard, et réglez les **Minutes de
réunion de la démo** (120 proposées).

- C'est une **enveloppe unique** : elle compte les réunions depuis le début de la démo et ne se
  renouvelle jamais. Elle remplace le quota du groupe ; le groupe garde ses autres droits.
- Une réunion supprimée reste comptée : supprimer ne rend pas de minutes.
- **Épuisée**, la personne ne peut plus démarrer de réunion ; ses comptes rendus restent consultables.
  Un message l'invite à se rapprocher de la personne qui lui a ouvert le compte.
- La liste des comptes porte la pastille **Démo** ; la partie **Crédit de temps**, en bas de la page
  **Administration → Les personnes → Groupes et crédit de temps**, montre ce qui reste de l'enveloppe.
- Changer le nombre de minutes ne remet pas le compteur à zéro. **Décocher** la case fait du compte
  un compte ordinaire, avec son historique.
- Un administrateur n'est jamais en démo : décochez la démo avant de passer le compte
  **Administrateur**.

## Désactiver, réactiver

L'interrupteur **Actif**, sur la ligne du compte, agit tout de suite :

- **désactivé** : les sessions sont fermées, la personne ne peut plus entrer ; ses réunions et ses
  réglages sont conservés ;
- **réactivé** : elle retrouve tout.

Désactivez plutôt que supprimer tant qu'un doute existe : c'est réversible.

## En cas de problème

| Ce qui arrive | Quoi faire |
|---|---|
| « Un compte existe déjà avec cette adresse. » | Le compte existe, peut-être créé par une connexion Google ou Microsoft : cherchez-le dans la liste. |
| « Impossible : c'est le dernier administrateur actif. » | Donnez d'abord le rôle **Administrateur** à un autre compte. |
| « Vous ne pouvez pas appliquer cette action à votre propre compte. » | Un autre administrateur doit le faire. |
| Le compte n'apparaît pas dans la liste | La liste charge les comptes cent par cent : **Afficher la suite**, en bas de la liste, ou **Rechercher un utilisateur…**. |
