# Le moteur de La Barre

Le moteur lit un document de marque ou rédige la plateforme d'une marque ou d'une gamme à partir du
cadrage d'une mission. C'est Codex (OpenAI), en ligne de commande, connecté au compte ChatGPT de
l'agence. Ce qu'il propose n'est jamais écrit sans qu'on le choisisse, et chaque champ retenu entre
comme une proposition à contresigner.

## Où il tourne

- **Sur le poste de l'agence** (`node servir.mjs`) : le Codex de l'application ChatGPT, connecté au compte
  de ce poste. Les routes du moteur ne répondent qu'à cette machine.
- **Sur le serveur** (image Docker) : `@openai/codex`, version figée dans le `Dockerfile`. Sa connexion vit
  dans le volume des dépôts (`CODEX_HOME=/app/depots/.moteur-codex`) ; le serveur ne sert jamais un
  chemin caché. Les routes du moteur ne répondent qu'à La Fusée, qui présente `BARRE_MOTEUR_TOKEN`.

## Mise en service sur le serveur

1. Poser le même secret `BARRE_MOTEUR_TOKEN` (32 caractères au moins) sur l'application La Barre et sur
   La Fusée, puis redéployer les deux.
2. Un administrateur ouvre une marque, « Importer des informations », puis « Connecter le moteur ».
   OpenAI donne un lien et un code (15 minutes) : se connecter au compte ChatGPT de l'agence et saisir le
   code. Le panneau passe seul à « connecté ».
3. Ne jamais copier le fichier de connexion d'un poste sur le serveur : les deux se déconnecteraient l'un
   l'autre.

## Les routes

| Route | Qui | Ce qu'elle fait |
|---|---|---|
| `GET /ingestion/etat` | équipe | Le moteur est-il prêt ; `connectable` s'il attend sa connexion. |
| `POST /ingestion/marque` | rôles d'écriture | Lance une lecture (`fichier` ou `texte`) ou une rédaction (`mode: "rediger"`, `texte` = cadrage). Rend une tâche (202). |
| `GET /ingestion/tache/<id>` | équipe | Le résultat d'une tâche quand elle est finie. |
| `GET`/`POST /moteur/connexion` | administrateurs | Connexion du moteur par code d'OpenAI. |

Délai d'une tâche : `LA_BARRE_INGESTION_DELAI` secondes (420 par défaut). Une seule à la fois.
