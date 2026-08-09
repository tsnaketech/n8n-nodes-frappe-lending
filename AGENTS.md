# AGENTS.md

Guide pour les agents IA travaillant sur ce dépôt.

## Contexte du projet

Package de nœuds communautaires n8n, écrit en TypeScript, publié sous le nom
`n8n-nodes-frappe-lending`. Il expose **un nœud**, `Frappe Lending`, qui pilote
[Frappe Lending](https://github.com/frappe/lending) (l'app `lending`) via l'API REST
générique de Frappe.

Ce package fait partie d'une famille de sept : le nœud générique `n8n-nodes-frappe` et les
six nœuds applicatifs `n8n-nodes-frappe-crm`, `-helpdesk`, `-hrms`, `-insights`, `-learning`
et `-lending`.
Tous partagent le **même credential** `frappeApi` et la **même couche transport**, chacun
dans sa propre copie — un import ne franchit pas la frontière d'un package npm. Voir
[docs/CREDENTIALS.md](docs/CREDENTIALS.md) — c'est le document à lire avant de toucher au
credential ou à `GenericFunctions.ts`.

Le dépôt est sous git, `origin` pointant sur
`github.com/tsnaketech/n8n-nodes-frappe-lending`. La CI et la publication npm se déclenchent
depuis GitHub — voir `.github/workflows/`.

## Structure

```
nodes/FrappeLending/FrappeLending.node.ts    Nœud : description + boucle execute()
nodes/FrappeLending/GenericFunctions.ts      Transport Frappe (requête, pagination, erreurs)
nodes/FrappeLending/types.ts                 resource → doctype, et typage des dates par resource
nodes/FrappeLending/descriptions/            Une description par resource + CommonDescription
credentials/FrappeApi.credentials.ts         Credential partagé (siteUrl + apiKey + apiSecret)
icons/frappe-lending.svg                     Icône du nœud
icons/frappe.svg, frappe.dark.svg            Icônes du credential (light/dark)
docs/CREDENTIALS.md                          Architecture du credential partagé
.github/workflows/ci.yml                     lint + build sur PR et push sur main
.github/workflows/publish.yml                Publication npm avec provenance sur tag *.*.*
```

`tsconfig.json` compile `credentials/**` et `nodes/**` vers `dist/`. Les chemins déclarés
dans `package.json` → `n8n.nodes` / `n8n.credentials` pointent vers `dist/`, pas vers les
sources : **toute création ou renommage de nœud doit être répercuté dans ces deux tableaux**,
sinon n8n ne charge rien et il n'y a aucune erreur explicite.

## Commandes

```bash
npm install
npm run build        # n8n-node build → dist/ (JS compilé + icônes copiées)
npm run build:watch  # tsc --watch
npm run dev          # n8n-node dev (boucle de dev avec n8n)
npm run lint         # n8n-node lint — même commande que la CI
npm run lint:fix
npm run release      # release interactive : lint, build, bump, tag, push → déclenche publish.yml
```

La CI n'exécute que `npm ci`, `npm run lint`, `npm run build`. Il n'y a **aucun test**
dans le dépôt et aucun runner de test configuré ; ne pas inventer `npm test`. Si un
changement mérite d'être vérifié, le faire via `npm run build` puis un chargement réel
dans n8n (voir README, section « Development »).

`npm run lint` sort en succès **sans warning**. Le seul qui apparaissait,
`icon-prefer-themed-variants`, est désactivé ligne à ligne dans le nœud, avec sa
justification en commentaire : l'icône est un fichier unique, et c'est délibéré — le badge
Frappe Lending porte son propre fond vert (`#61a85f`) et tient le contraste sur les deux
thèmes. La règle vérifie seulement qu'`icon` n'est pas une chaîne littérale, sans jamais
comparer les deux fichiers : la forme `{ light, dark }` pointant deux fois le même chemin la
satisferait sans rien changer à l'écran. Ne pas réactiver la règle sans en discuter.

## Conventions de code

- Prettier (`prettier.config.js`) : **tabulations**, largeur 100, guillemets simples,
  points-virgules, virgules finales partout, fins de ligne LF.
- ESLint : config `@n8n/node-cli/eslint`, non personnalisée. Elle impose les règles n8n sur
  le nommage des paramètres, `displayName`, l'ordre **alphabétique** des options et des
  champs de collection, la ponctuation finale des `description` — ces erreurs de lint sont
  des vraies contraintes de la plateforme, ne pas les désactiver avec un commentaire sans
  raison. `npm run lint:fix` en corrige la majorité — lire la mise en garde plus bas
  avant de le lancer.
- TypeScript en `strict`, avec `noUnusedLocals` et `noImplicitReturns` : du code mort ou une
  branche sans `return` casse le build.
- Importer les types depuis `n8n-workflow` en `import type`, et les valeurs
  (`NodeConnectionTypes`, `NodeOperationError`) en import normal.
- Les commentaires expliquent **pourquoi**, pas quoi — en particulier les particularités de
  Frappe (champs `fetch_from`, `permlevel`, `docstatus`) qui ne se devinent pas à la lecture.

## Patterns n8n à respecter

- Requêtes HTTP : passer par `frappeApiRequest` / `frappeMethodRequest` de
  `GenericFunctions.ts`, jamais par `fetch`/`axios` directement.
- Boucle sur les items : itérer `this.getInputData()`, renseigner `pairedItem: { item: i }` sur
  chaque sortie, et honorer `this.continueOnFail()` avant de relancer l'erreur.
- Erreurs : `NodeApiError` pour les échecs HTTP (déjà fait par `frappeApiRequest`, qui parse
  `_server_messages`), `NodeOperationError` pour les erreurs de configuration. Ne pas laisser
  remonter une `Error` brute.
- Le nœud expose `usableAsTool: true` (utilisable par les agents IA n8n) — garder les
  `description` et `action` des opérations lisibles, elles servent de doc à l'agent.

## Spécificités Frappe Lending à connaître

- **Version ciblée : `version-16`.** Le nœud a été testé de bout en bout contre un site réel
  en Frappe Framework 16.29 / Frappe Lending 16.3 / ERPNext 16.30. Quatre écarts avec
  `version-15` ont été relevés et sont désormais assumés côté v16 : `Loan Demand` n'existe
  pas en v15 ; `lending.api` non plus (donc ni Simulate, ni Get Due Details, ni Apply
  Charge) ; `Loan Application.status` était `allow_on_submit` en v15 et ne l'est plus ;
  `value_date` n'existait pas sur `Loan Repayment` / `Loan Write Off` et y est maintenant
  obligatoire. Le desk a aussi migré de `/app/…` vers `/desk/…` (`/desk/loans`), ce qui ne
  change rien aux chemins REST.
  Avant de « corriger » une valeur de Select ou un champ obligatoire, **relire le schéma du
  site** (`GET /api/resource/DocType/<nom>`) plutôt que le dépôt GitHub sur `develop` : les
  deux divergent régulièrement, et Frappe valide les Select côté serveur — proposer une
  valeur absente ne dégrade pas, elle fait échouer l'insertion.
- **Champs obligatoires invisibles dans le schéma.** L'indicateur `reqd` ne suffit pas :
  `Loan Product` refuse la création sans ses quatre `collection_offset_sequence_*`, validées
  en Python et sans `reqd`. Inversement `posting_date` est `reqd` sur `Loan Repayment` et
  `Loan Write Off` mais leur `validate()` fait `self.posting_date = get_datetime()` **sans
  condition** : le nœud ne l'expose donc pas, et c'est `value_date` qui date les écritures
  (`loan_repayment.py` passe `posting_date=self.value_date` à tout ce qu'il génère). Un
  champ qu'on ne peut pas écrire est pire qu'un champ absent : ne pas le remettre.

- **Doctypes** : les noms exacts sont dans `types.ts`, vérifiés contre
  `github.com/frappe/lending`, répertoire `lending/loan_management/doctype/`. Attention aux
  renommages issus de la sortie du module hors d'ERPNext : `Loan Type` → **`Loan Product`**,
  `Loan Security Pledge` → `Loan Security Assignment`, `Loan Security Unpledge` →
  `Loan Security Release`. Les anciens noms renvoient 404 et traînent encore dans la
  documentation ERPNext v13.
- **`docstatus`** : tous les doctypes exposés sauf `Loan Product` et `Loan Security` sont
  submittables. C'est **la** particularité de ce nœud : un document comptable en brouillon
  ne fait rien — un `Loan Disbursement` non soumis ne déplace aucun argent, un
  `Loan Repayment` non soumis ne solde aucune `Loan Demand`. D'où les opérations `submit`
  (via `frappe.client.submit`) et `cancel` (via `frappe.client.cancel`) à côté du CRUD.
  `frappe.client.submit` exige le **document entier** : côté serveur il fait
  `frappe.get_doc(doc)`, qui construit un objet depuis le dict reçu au lieu d'en charger un.
  D'où la relecture GET avant chaque soumission — ne pas essayer de l'économiser.
- **Méthodes métier de l'app** : au-delà de `/api/resource`, `lending` whiteliste ses propres
  endpoints, dont quatre sont exposés comme opérations — `lending.api.get_repayment_schedule`
  (Simulate), `lending.api.get_due_details`, `lending.api.apply_charge` et
  `lending.…doctype.loan.loan.request_loan_closure`. Les deux premiers **ne créent rien** :
  ils calculent et répondent via l'enveloppe `{ "message": … }`, déjà déballée par
  `frappeMethodRequest`. Avant d'ajouter une opération métier, chercher d'abord un
  `@frappe.whitelist()` existant dans le dépôt `lending` — `lending/api.py` est la surface
  publique voulue par l'app.
  Deux méthodes sont écartées volontairement : `make_loan_disbursement` et
  `make_repayment_entry` ne font que préremplir un brouillon depuis le prêt, ce que
  `POST /api/resource` fait déjà avec plus de champs — et `make_loan_disbursement` croise
  `posting_date` et `disbursement_date` en amont (`loan.py`), ce dont on n'hérite pas en
  créant le document directement. Ne pas « corriger » ce choix sans vérifier que le bug amont
  a disparu.
- **`permlevel`** : `Loan Application.status` est en permlevel 1. L'écrire demande un rôle
  habilité côté Frappe (`Loan Manager`), pas une option côté n8n. En v16 il n'est de plus
  **pas** `allow_on_submit` — aucun champ de `Loan Application` ne l'est —, donc Approve et
  Reject n'opèrent que sur un brouillon. C'est ce que garde le test `docstatus !== 0` dans
  le nœud ; le relâcher ferait remonter un « Not allowed to change Status after submission »
  brut de Frappe.
- **`fetch_from`** : les champs read-only alimentés depuis un autre doctype (le `company`,
  l'`applicant` et l'`applicant_type` d'un `Loan Disbursement`, le `loan_product` d'un
  `Loan Repayment`) ne doivent **pas** être exposés — Frappe les écrase de toute façon. Un
  champ portant un `fetch_from` **sans** `read_only` (le `rate_of_interest` d'un `Loan`, le
  `haircut` d'une `Loan Security`) est en revanche une surcharge légitime : le laisser vide
  hérite, le remplir surcharge.
- **Montants calculés** : sur un `Loan Repayment`, tout sauf `amount_paid` est read-only.
  C'est Frappe qui ventile le montant entre pénalités, intérêts, frais et capital, suivant la
  séquence d'imputation du produit. Ne pas exposer de ventilation manuelle.
- **Dates** : Frappe stocke des datetimes naïfs dans le fuseau du site. La conversion est
  faite par `normalizeDates()` dans le nœud. Contrairement au nœud HRMS, le typage n'est
  **pas** global : `DATE_FIELD_KINDS` dans `types.ts` associe *(resource, champ) → date |
  datetime*, parce qu'un même nom de champ change de type d'un doctype à l'autre —
  `posting_date` est un Date sur `Loan` et un Datetime sur `Loan Repayment`, `value_date` un
  Datetime sur `Loan Repayment` et un Date sur `Loan Write Off`. **Tout nouveau champ date
  doit y être ajouté sous sa resource**, sinon il part au format ISO et Frappe le rejette ou
  le décale — et sur un prêt, un décalage d'heure fausse l'intérêt couru.

Un script jetable permet de vérifier cette dernière règle : charger `dist/`, parcourir les
propriétés `type: 'dateTime'` de chaque resource et croiser avec `DATE_FIELD_KINDS` dans les
deux sens (aucun champ manquant, aucune entrée orpheline). À refaire après tout ajout de
champ date.

Le même script gagne à être étendu en diff de schéma : dumper `GET /api/resource/DocType/<nom>`
pour chaque doctype de `DOCTYPE_BY_RESOURCE`, puis confronter les propriétés du nœud au
schéma réel — champs proposés qui n'existent pas, obligatoires non exposés, `Date` typé
`Datetime`, read-only offerts en écriture. C'est ce qui a fait apparaître les écarts v15/v16 ;
les seuls faux positifs attendus sont les options de requête de Get Many (`fields`, `filters`,
`offset`, `orFilters`, `sortField`, `sortOrder`) et les paramètres des méthodes métier.

Pour les essais contre un site réel, les identifiants viennent des variables d'environnement
`FRAPPE_URL`, `FRAPPE_API_KEY` et `FRAPPE_API_SECRET` — ne jamais les écrire en dur dans un
script de test.

## Attention avec `npm run lint:fix`

L'autofix de `node-param-description-missing-final-period` **casse les descriptions
construites en template literal** : il a déjà remplacé, dans un package frère, une description
`` `... ${hint}` `` par une chaîne littérale tronquée, supprimant l'interpolation au passage —
le build ne le voit pas, seul `noUnusedLocals` a signalé le paramètre devenu inutilisé. Ce
dépôt en compte 23. Après un `lint:fix`, relire le diff des fichiers `descriptions/` plutôt
que de le supposer sûr.

## Sélecteurs (champs Link)

Aucun champ pointant vers un autre enregistrement Frappe n'est en texte libre. Cinq blocs
portent ce mécanisme dans `FrappeLending.node.ts` :

| Bloc | Rôle |
| --- | --- |
| `searchIn` | recherche paginée dans un doctype, filtrage côté Frappe |
| `searchDocuments` | le champ **Document** ; résout le doctype depuis le paramètre `resource` |
| `linkSearch(doctype, titleField?)` | fabrique une recherche pour un champ Link |
| `linkOptions(doctype, { filters?, labelField? })` | fabrique une liste déroulante |
| `unwrapResourceLocators` | déballe les locators d'une collection avant l'envoi |

**Ces blocs sont identiques au caractère près dans les six packages applicatifs**, au même
titre que le transport (règle n°0) : une correction ici se reporte partout.

### À ne pas casser

- **`documentId` est un `resourceLocator`.** Le lire sans `{ extractValue: true }` renvoie
  `{ __rl, mode, value }` et Frappe reçoit `[object Object]` dans l'URL. Même chose pour tout
  champ Link exposé au premier niveau.
- **Les locators d'une collection ne sont pas déballés par n8n.**
  `getNodeParameter('additionalFields', i)` rend les objets bruts : passer par
  `unwrapResourceLocators` avant de construire le corps. n8n ne déballe que si l'on adresse le
  paramètre par son chemin exact, ce qui imposerait un appel par champ.
- **Une méthode `listSearch` ignore quel champ l'a appelée.** D'où une méthode liée par doctype
  cible, produite par la fabrique — et non une méthode générique.

### Choisir entre recherche et liste déroulante

Le critère est la **nature** du doctype, pas son nombre de lignes actuel : `Address` ou
`Project` peuvent être vides sur un site de test et sans limite en production.

- **Recherche** pour ce que l'activité alimente : personnes, documents transactionnels, et les
  listes ISO volumineuses (`Country`, 250 lignes).
- **Liste déroulante** pour ce qu'un administrateur maintient. `Currency` y entre grâce au
  filtre `enabled = 1`, qui ramène ~150 lignes à une poignée.

### Champ titre : se lire, jamais se deviner

Lire **`title_field` et `autoname`** dans `/api/resource/DocType/<nom>` avant de renseigner
`TITLE_FIELD_BY_RESOURCE` ou l'argument `titleField`. Quand l'`autoname` est `field:x` ou
`format:{####} {title}`, le `name` porte déjà le libellé et en ajouter un le répète
(« 0002 Introduction — Introduction »).

Les deux fabriques retombent sur `name` seul si Frappe refuse le champ, donc **une erreur ici
ne casse rien et ne se voit pas** : elle se contrôle sur des données réelles, pas au jugé.

### Détecter un champ Link

Se fier à ce que le doctype **déclare**, pas au libellé des descriptions du nœud. Un comptage
fondé sur la mention « Link to » avait manqué 16 champs sur le seul package HRMS. Penser aussi
aux **Custom Fields** : ils n'apparaissent pas dans `DocType.fields` et se lisent séparément
via le doctype `Custom Field`.

### `REQUIRED_ON_CREATE` a une source unique

La liste des champs exposés au premier niveau à la création est déclarée **dans le fichier de
description** de la ressource et exportée (`LOAN_REQUIRED_ON_CREATE`, etc.) ; le nœud
l'importe pour composer son `Record`. Ne pas la réécrire dans le nœud : les deux copies
existaient et avaient déjà divergé.

### Contrainte ESLint sur les listes dynamiques

Un champ `type: 'options'` alimenté par `loadOptionsMethod` impose un `displayName` suffixé
« Name or ID » et une `description` strictement égale au texte « Choose from the list, or
specify an ID using an expression ». Aucune précision métier ne peut y rester : sa place est
dans le README.

## Documentation

Quatre READMEs traduits (`README.md`, `.fr.md`, `.es.md`, `.de.md`). Un changement visible par
l'utilisateur (nouvelle opération, nouveau credential, prérequis) doit être répercuté dans
**les quatre**, sinon les traductions divergent silencieusement.

`docs/CREDENTIALS.md` est écrit pour toute la famille de nœuds Frappe : y ajouter un nœud
consommateur quand il arrive, et ne jamais y dupliquer le contenu du README. **Sept**
packages embarquent aujourd'hui `frappeApi` (le générique, plus CRM, Helpdesk, HRMS,
Insights, Learning et Lending) ; le compte est écrit noir sur blanc dans ce fichier, le
corriger en même temps que la table.

Le README documente aussi **ce que le nœud ne couvre pas** (chaîne de garanties au-delà du
registre, tables enfants, restructurations, traitements par lot). Ces manques sont assumés :
si l'un d'eux est comblé, retirer la ligne correspondante des quatre READMEs.

## GitHub Actions

Les workflows GitHub Actions doivent toujours utiliser des versions existantes et stables
des actions officielles. **Ne jamais inventer ou supposer une version majeure.**

- Vérifier la dernière version disponible avant de modifier un workflow.
- Préférer un tag de version (`@v4`, `@v5`, etc.) ou, idéalement, un commit SHA lorsque la
  reproductibilité ou la sécurité est importante.
- Si la version n'est pas certaine, consulter le dépôt officiel de l'action plutôt que de
  la deviner.

## Publication

`publish.yml` se déclenche sur un tag `*.*.*` et publie sur npm avec provenance
(exigence n8n depuis mai 2026). Nécessite `@n8n/node-cli` ≥ 0.23.0. Ne pas publier
manuellement (`npm publish`) : cela produit un package sans attestation de provenance,
que n8n refusera.
