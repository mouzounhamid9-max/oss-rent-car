# OSS Rent Car

Code de l'application de gestion de l'agence. **Aucune donnée de l'agence n'est ici** : ni client, ni voiture, ni papier, ni mot de passe.

- `code-a-coller.txt` : la page web (Google Apps Script).
- `copie.js` : le programme du PC principal qui copie Google Drive et reçoit les corrections.
- `version.json`, `version.sig` : numéro de la version, empreinte des fichiers et signature.

Le PC principal cherche une nouvelle version toutes les 10 minutes. Il refuse une version dont la signature ou les fichiers ne correspondent pas. Le propriétaire peut bloquer les mises à jour en créant « BLOQUER LES MISES A JOUR.txt » à côté du programme.

`docs/micro.html` : petite fenêtre qui enregistre la voix et rend le son à l'application. Elle ne garde rien et n'envoie rien ailleurs.
