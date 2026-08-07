# n8n-nodes-frappe-lending

Package de nœuds communautaires n8n pour [Frappe Lending](https://github.com/frappe/lending), le système de gestion de crédit bâti sur ERPNext. Il permet de piloter tout le cycle de vie d'un prêt — produits, demandes, prêts, décaissements, remboursements, abandons de créance et garanties — depuis vos workflows n8n.

[n8n](https://n8n.io/) est une plateforme d'automatisation de workflows sous [licence fair-code](https://docs.n8n.io/reference/license/).

Autres langues : [English](README.md) · [Español](README.es.md) · [Deutsch](README.de.md)

[Installation](#installation)
[Credentials](#credentials)
[Opérations](#opérations)
[Utilisation](#utilisation)
[Compatibilité](#compatibilité)
[Ressources](#ressources)
[Historique des versions](#historique-des-versions)
[Développement](#développement)

## Installation

Suivez le [guide d'installation](https://docs.n8n.io/integrations/community-nodes/installation/) de la documentation n8n sur les nœuds communautaires, avec `n8n-nodes-frappe-lending` comme nom de package.

**Auto-hébergé, via l'interface n8n** — allez dans **Settings > Community nodes > Install**, saisissez `n8n-nodes-frappe-lending` et validez.

**Auto-hébergé, manuellement :**

```bash
cd ~/.n8n/custom
npm install n8n-nodes-frappe-lending
```

Redémarrez n8n, puis cherchez « Frappe Lending » dans le panneau des nœuds.

## Credentials

Ce package utilise un seul type de credential, **Frappe API** (`frappeApi`) — le *même* que les nœuds Frappe CRM, Frappe Helpdesk et Frappe HR. S'il est déjà configuré, le nœud Frappe Lending peut le sélectionner directement.

### Générer les clés API dans Frappe

1. Sur votre site Frappe, ouvrez l'utilisateur au nom duquel n8n doit agir (`/desk/user`).
2. Descendez jusqu'à **Settings > API Access** et cliquez sur **Generate Keys**.
3. Copiez l'**API Secret** — il n'est affiché qu'une fois — ainsi que l'**API Key** visible sur la fiche utilisateur.

Le nœud n8n agit **en tant que** cet utilisateur : il hérite de ses rôles et de ses permissions. Si un appel échoue sur une erreur de permission, regardez les rôles sur le doctype plutôt que le credential.

### Renseigner le credential

| Champ      | Exemple                         | Remarques                                                           |
| ---------- | ------------------------------- | ------------------------------------------------------------------- |
| Site URL   | `https://mon-site.frappe.cloud` | Racine du site. Un `/app` ou un `/` final est retiré automatiquement |
| API Key    | `a1b2c3d4e5f6g7h`               |                                                                     |
| API Secret | `s1e2c3r4e5t6`                  | Stocké chiffré par n8n                                              |

Les requêtes sont authentifiées par le header `Authorization: token {apiKey}:{apiSecret}`. Le bouton **Test** valide la connexion : il appelle `/api/method/frappe.auth.get_logged_user` et échoue si le site répond en tant que `Guest`, ce que Frappe renvoie quand les clés ne sont pas reconnues.

### Un seul credential pour tous les nœuds Frappe

`frappeApi` n'est volontairement **pas** spécifique au crédit. Frappe authentifie un *utilisateur sur un site*, pas une application : la même clé API vaut pour Frappe Lending, Frappe CRM, Frappe Helpdesk et Frappe HR, qui vivent sur le même site et partagent le même endpoint `/api`.

Créez un credential par *site* (« Frappe – prod », « Frappe – recette »), pas un par application. Voir [docs/CREDENTIALS.md](docs/CREDENTIALS.md) pour l'architecture complète, la liste des nœuds consommateurs et les rôles Frappe nécessaires à chaque opération.

## Opérations

| Resource                | Doctype Frappe            | Opérations                                                                    |
| ----------------------- | ------------------------- | ----------------------------------------------------------------------------- |
| Loan Product            | `Loan Product`            | Create, Get, Get Many, Update, Delete                                          |
| Loan Application        | `Loan Application`        | Create, Get, Get Many, Update, Delete, Submit, Cancel, **Approve**, **Reject** |
| Loan                    | `Loan`                    | Create, Get, Get Many, Update, Delete, Submit, Cancel, **Get Due Details**, **Apply Charge**, **Request Closure** |
| Loan Disbursement       | `Loan Disbursement`       | Create, Get, Get Many, Update, Delete, Submit, Cancel                          |
| Loan Repayment          | `Loan Repayment`          | Create, Get, Get Many, Update, Delete, Submit, Cancel                          |
| Loan Write Off          | `Loan Write Off`          | Create, Get, Get Many, Update, Delete, Submit, Cancel                          |
| Loan Security           | `Loan Security`           | Create, Get, Get Many, Update, Delete                                          |
| Loan Repayment Schedule | `Loan Repayment Schedule` | Get, Get Many, **Simulate** — aucune écriture                                  |
| Loan Interest Accrual   | `Loan Interest Accrual`   | Get, Get Many — lecture seule                                                  |
| Loan Demand             | `Loan Demand`             | Get, Get Many — lecture seule                                                  |

Toutes les opérations passent par l'API REST standard de Frappe, `/api/resource/{doctype}`, en `GET`, `POST`, `PUT` et `DELETE`. Submit, Cancel, Approve et Reject appellent en plus `/api/method/frappe.client.submit` ou `/api/method/frappe.client.cancel`. Simulate, Get Due Details, Apply Charge et Request Closure appellent les méthodes whitelistées propres à l'app `lending` — voir plus bas.

Les noms de doctypes ont été vérifiés contre [github.com/frappe/lending](https://github.com/frappe/lending), répertoire `lending/loan_management/doctype/`.

> **`Loan Type` s'appelle désormais `Loan Product`.**
> Le doctype a été renommé quand le module de crédit a été sorti d'ERPNext pour devenir une application à part. Les tutoriels et la documentation ERPNext v13 disent encore `Loan Type`, et `/api/resource/Loan Type` renvoie 404 sur un site à jour. Deux doctypes de garantie ont été renommés en même temps : `Loan Security Pledge` → `Loan Security Assignment`, et `Loan Security Unpledge` → `Loan Security Release`.

> **Loan Repayment Schedule, Loan Interest Accrual et Loan Demand sont en lecture seule, volontairement.**
> Les trois sont **générés** par l'application : l'échéancier au **décaissement** d'un prêt (et régénéré à chaque restructuration, tranche ou paiement anticipé), les intérêts courus par le job planifié derrière `Process Loan Interest Accrual`, les échéances appelées par `Process Loan Demand`. Chaque montant qu'ils portent est recalculé depuis le prêt, son échéancier et son historique d'accruals, et chacun génère sa propre écriture comptable. En écrire un via REST serait soit écrasé par la prochaine exécution planifiée, soit laisserait le grand livre du prêt en désaccord avec ses propres tables enfants.

### Les endpoints métier de l'application

Au-delà des resources REST, l'app `lending` expose quelques méthodes whitelistées à elle. Quatre sont offertes comme opérations, parce qu'elles font ce que `/api/resource` ne sait pas exprimer :

| Opération                                   | Méthode Frappe                                                    | Ce qu'elle fait                                                            |
| ------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Loan Repayment Schedule → **Simulate**      | `lending.api.get_repayment_schedule`                              | Construit un échéancier en mémoire et renvoie les échéances — **rien n'est créé** |
| Loan → **Get Due Details**                  | `lending.api.get_due_details`                                     | Ce qui est dû à une date : capital, intérêts, pénalités et frais en retard |
| Loan → **Apply Charge**                     | `lending.api.apply_charge`                                        | Applique des frais et génère la `Loan Demand` correspondante               |
| Loan → **Request Closure**                  | `lending.…doctype.loan.loan.request_loan_closure`                 | Clôture un prêt soldé, ou le passe en `Loan Closure Requested`             |

**Simulate** est celle à utiliser pour chiffrer : elle prend un produit, un montant, un taux et une durée, et renvoie un item n8n par échéance — sans `Loan`, sans `Loan Application`, sans aucun document. **Get Due Details** répond à la question du recouvrement en un appel, au lieu de parcourir les `Loan Demand` et d'en faire la somme soi-même.

Deux autres méthodes, `make_loan_disbursement` et `make_repayment_entry`, ne sont volontairement **pas** utilisées. Elles se contentent de préremplir un brouillon depuis le prêt, ce que `POST /api/resource` fait déjà en exposant davantage de champs — et `make_loan_disbursement` affecte `disbursement_date` depuis son argument `posting_date` et inversement, si bien que les deux dates ressortent inversées. Créer le document directement évite d'hériter de ça.

### Doctypes soumettables et `docstatus`

Tous les doctypes de ce nœud sauf `Loan Product` et `Loan Security` sont **soumettables** dans Frappe : ils portent un `docstatus` valant `0` (brouillon), `1` (soumis) ou `2` (annulé).

C'est plus déterminant ici que dans un nœud CRM ou RH, parce qu'**un document comptable en brouillon ne fait rien**. `POST /api/resource/Loan Disbursement` insère un enregistrement ; il ne déplace aucun argent, ne génère aucune écriture au grand livre et ne produit aucun échéancier. Un `Loan Repayment` en brouillon ne solde aucune échéance. Create n'est donc que la moitié de l'opération.

D'où les opérations **Submit** et **Cancel** exposées à côté du CRUD :

- **Submit** relit le document, refuse bruyamment s'il est déjà soumis ou annulé, puis appelle `frappe.client.submit`. Cette relecture n'est pas facultative : `frappe.client.submit` prend un document entier, car côté serveur il fait `frappe.get_doc(doc)`, qui construit un objet à partir du dictionnaire reçu au lieu d'en charger un.
- **Cancel** vérifie que le document est soumis, puis appelle `frappe.client.cancel`. Annuler contrepasse les écritures du document, et Frappe refuse quand un document ultérieur en dépend — impossible d'annuler un décaissement tant qu'un remboursement s'appuie dessus. Cette erreur est remontée telle quelle.

Frappe refuse par ailleurs de *modifier* un document soumis : **Update** sur un enregistrement en `docstatus: 1` échoue pour tout champ non marqué `allow_on_submit`. Sur un `Loan`, ce sont Freeze Account, Freeze Date, Manual NPA, Unmark NPA et les trois champs de limite « Line of Credit » ; sur un `Loan Repayment`, uniquement Manual Remarks. Pour le reste, annulez et amendez dans Frappe.

### Approuver / refuser une demande de prêt

`Loan Application.status` est un champ `Select` (`Open`, `Approved`, `Rejected`) déclaré au **permlevel 1** — l'écrire demande un rôle habilité au permlevel 1, typiquement `Loan Manager`.

Le nœud fait donc, dans l'ordre :

1. un `GET` du document, pour lire son `docstatus` courant ;
2. un refus explicite s'il est déjà soumis ou annulé — Frappe fige ces états, et la solution est Cancel + Amend, pas un échec silencieux ;
3. le passage de `status` à `Approved` ou `Rejected` ;
4. un `POST /api/method/frappe.client.submit` avec le document résultant, qui enregistre *et* soumet en un aller-retour.

L'option **Submit** (active par défaut) contrôle l'étape 4. Une demande approuvée ne devient un `Loan` qu'une fois soumise : la désactiver laisse donc l'octroi à mi-chemin — ne le faites que si une étape ultérieure de votre workflow s'occupe de la soumission.

### Ce que ce nœud ne couvre pas

Manques assumés en 0.1.0, tous réalisables depuis l'interface Frappe ou via le nœud HTTP Request :

- **Les garanties au-delà du registre.** `Loan Security` (le bien nantissable) est exposé ; `Loan Security Type`, `Loan Security Price`, `Loan Security Assignment` et `Loan Security Release` ne le sont pas. Nantir une garantie sur un prêt se fait donc toujours dans Frappe.
- **Les tables enfants.** `Loan Application.proposed_pledges`, `documents` et `co_applicants`, ainsi que les tables de frais, ne sont pas exposées. Frappe les valide contre plusieurs autres doctypes, et une ligne partiellement remplie est rejetée d'une façon difficile à expliquer depuis un workflow.
- **Restructurations, remboursements exceptionnels et ajustements.** `Loan Restructure`, `Loan Refund`, `Loan Adjustment` et `Loan Balance Adjustment` sont des exceptions de cycle de vie avec leurs propres chaînes de validation.
- **Les traitements par lot.** `Process Loan Interest Accrual`, `Process Loan Demand` et `Process Loan Security Shortfall` sont des jobs planifiés. Les déclencher depuis un workflow est possible mais rarement souhaitable — ils sont déjà sur le planificateur de Frappe.

### Options de Get Many

| Option             | Correspond à                     | Remarques                                                         |
| ------------------ | -------------------------------- | ----------------------------------------------------------------- |
| Return All         | pagination auto de `limit_start` | Récupère 100 enregistrements par requête jusqu'à la dernière page |
| Limit              | `limit_page_length`              | Utilisé quand Return All est désactivé                            |
| Offset             | `limit_start`                    | Ignoré quand Return All est actif                                 |
| Fields             | `fields`                         | Séparés par des virgules, ou tableau JSON. Défaut : `["*"]`        |
| Filters (JSON)     | `filters`                        | Syntaxe de filtres Frappe                                         |
| Or Filters (JSON)  | `or_filters`                     | Même syntaxe, combinée en OU                                      |
| Sort Field / Order | `order_by`                       | par ex. `modified desc`                                            |

Frappe ne renvoie que la colonne `name` quand `fields` n'est pas précisé ; le nœud met donc `["*"]` par défaut pour vous donner le document complet.

Les filtres acceptent les deux formes Frappe — un objet pour une égalité simple, ou un tableau de triplets pour les opérateurs :

```json
{ "status": "Disbursed" }
```

```json
[["docstatus", "=", 1], ["days_past_due", ">", 30]]
```

Notez que Frappe ne renvoie **pas** les tables enfants dans une requête de liste. Pour lire les échéances d'un `Loan Repayment Schedule`, utilisez **Get** sur un échéancier plutôt que **Get Many** avec une liste de `fields`.

### Dates

Frappe stocke des datetimes **naïfs**, interprétés dans le fuseau du site (**Settings > System Settings > Time Zone**). Le nœud convertit les valeurs porteuses d'un fuseau — ce que produit le sélecteur de date n8n, par ex. `2026-08-15T09:00:00+02:00` ou `...Z` — vers le **fuseau du workflow n8n**, et laisse passer telles quelles les valeurs déjà sans fuseau.

Les champs `Date` sont envoyés en `YYYY-MM-DD`, les `Datetime` en `YYYY-MM-DD HH:mm:ss`. Gardez le fuseau de votre workflow n8n et celui de votre site Frappe identiques, sinon un remboursement enregistré à 09:00 arrivera à une autre heure — et sur un prêt, une heure n'a rien de cosmétique : la date de valeur est ce à partir de quoi les intérêts sont calculés.

**Ici, un même nom de champ n'est pas toujours du même type.** `posting_date` est un `Date` sur `Loan` et `Loan Application`, mais un `Datetime` sur `Loan Repayment`, `Loan Demand`, `Loan Interest Accrual` et `Loan Repayment Schedule`. `value_date` est un `Datetime` sur `Loan Repayment` et un `Date` sur `Loan Write Off`. Le nœud indexe donc son traitement des dates par *resource*, et non par nom de champ seul — voir `DATE_FIELD_KINDS` dans `nodes/FrappeLending/types.ts`.

**`posting_date` n'est pas modifiable sur `Loan Repayment` ni `Loan Write Off`, et le nœud ne le propose pas.** Les deux doctypes le déclarent `reqd`, ce qui induit en erreur : leur `validate()` fait `self.posting_date = get_datetime()` sans condition, donc toute valeur envoyée est remplacée par l'instant du traitement. C'est `value_date` qui compte — `loan_repayment.py` passe `posting_date=self.value_date` à chaque écriture qu'il génère.

### Gestion des erreurs

Frappe rapporte ses erreurs dans un champ `_server_messages` qui contient du JSON encodé *à l'intérieur* d'un JSON, souvent avec du HTML. Le nœud le déballe et fait remonter le vrai message — vous obtenez `Sanctioned Amount limit crossed for Loan Product CREDIT-AUTO-60` plutôt que `Request failed with status code 417`. À défaut, il se rabat sur le champ `exception`, puis sur le code HTTP.

Les réponses `401` et `403` portent une indication supplémentaire pointant vers le rôle Frappe plutôt que vers le credential, parce que c'est presque toujours la cause.

## Utilisation

Chaque exemple ci-dessous est un nœud que vous pouvez coller dans un workflow n8n. Remplacez le bloc `credentials` par le vôtre.

### Champs Link

Les champs qui pointent vers un autre enregistrement Frappe sont des sélecteurs, plus du texte
libre. Deux formes, choisies selon ce que contient le doctype visé :

- **Une liste cherchable** pour tout ce que l'activité alimente — prêts, comptes, décaissements. Le
  filtrage se fait côté Frappe, par pages de 50, et la liste affiche un libellé lisible à côté de
  l'identifiant : `ACC-LOAN-2026-00001 — Acme Corp`. Chacun garde un onglet **By Name** pour une
  valeur littérale ou une expression.
- **Une liste déroulante** pour les doctypes de configuration qu'un administrateur maintient —
  produits de prêt, centres de coût, modes de paiement. n8n les libelle `… Name or ID`.

Un sélecteur ne bloque jamais : si la liste ne peut pas être lue, le mode manuel accepte toujours
l'identifiant. À noter, un champ cherchable est stocké sous la forme
`{ "__rl": true, "mode": …, "value": … }`, d'où son écriture complète dans les exemples.


### Loan Product — create

```json
{
	"parameters": {
		"resource": "loanProduct",
		"operation": "create",
		"product_code": "CREDIT-AUTO-60",
		"product_name": "Crédit auto 60 mois",
		"company": "Acme SAS",
		"rate_of_interest": 4.9,
		"additionalFields": {
			"is_term_loan": true,
			"repayment_schedule_type": "Monthly as per repayment start date",
			"maximum_loan_amount": 40000,
			"penalty_interest_rate": 12,
			"grace_period_in_days": 5,
			"loan_account": {
				"__rl": true,
				"mode": "name",
				"value": "Loans and Advances (Assets) - A"
			},
			"payment_account": {
				"__rl": true,
				"mode": "name",
				"value": "Bank Account - A"
			},
			"disbursement_account": {
				"__rl": true,
				"mode": "name",
				"value": "Bank Account - A"
			},
			"interest_income_account": {
				"__rl": true,
				"mode": "name",
				"value": "Interest Income - A"
			},
			"penalty_income_account": {
				"__rl": true,
				"mode": "name",
				"value": "Interest Income - A"
			}
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Create Loan Product",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

`product_code` devient l'identifiant du document (`autoname: field:product_code`) : c'est donc lui que tout nœud ultérieur passe comme **Loan Product**. Les champs de compte sont des Links vers des enregistrements `Account` d'ERPNext : donnez le `name` du compte, abréviation de société incluse.

Seuls les comptes qu'un workflow règle réellement sont exposés. Le doctype en porte une vingtaine d'autres — comptes de suspens, de charges à payer, de remises et d'intérêts additionnels, plus les quatre séquences d'imputation. C'est du câblage de plan comptable : réglez-les une fois dans l'interface Frappe.

### Loan Application — create

```json
{
	"parameters": {
		"resource": "loanApplication",
		"operation": "create",
		"applicant_type": "Customer",
		"company": "Acme SAS",
		"loan_product": "CREDIT-AUTO-60",
		"additionalFields": {
			"applicant": "CUST-2026-00012",
			"applicant_email_address": "jean.martin@email.com",
			"applicant_phone_number": "+33 6 12 34 56 78",
			"loan_amount": 18000,
			"repayment_method": "Repay Over Number of Periods",
			"repayment_periods": 60,
			"loan_purpose": "Vehicle",
			"posting_date": "2026-07-30"
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Submit Loan Application",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

L'enregistrement est créé en brouillon, statut `Open`. `rate_of_interest`, `total_payable_amount` et `maximum_loan_amount` ne sont pas exposés : le doctype les marque read-only et Frappe les calcule depuis le produit.

Frappe rend `applicant_email_address` et `applicant_phone_number` obligatoires lorsque `applicant_type` vaut `Customer`.

### Loan Application — approve

```json
{
	"parameters": {
		"resource": "loanApplication",
		"operation": "approve",
		"documentId": {
			"__rl": true,
			"mode": "name",
			"value": "ACC-LOAP-2026-00001"
		},
		"approvalOptions": { "submit": true }
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Approve Application",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

**Reject** est le même nœud avec `"operation": "reject"` ; il passe le statut à `Rejected` et soumet à l'identique — une demande refusée est un document soumis, pas un document supprimé.

La sortie est le document soumis complet, `docstatus` compris, pour qu'un nœud aval puisse brancher dessus.

### Loan — create, puis submit

```json
{
	"parameters": {
		"resource": "loan",
		"operation": "create",
		"applicant_type": "Customer",
		"applicant": "CUST-2026-00012",
		"company": "Acme SAS",
		"loan_product": "CREDIT-AUTO-60",
		"additionalFields": {
			"loan_amount": 18000,
			"posting_date": "2026-08-01",
			"repayment_start_date": "2026-09-01",
			"repayment_method": "Repay Over Number of Periods",
			"repayment_periods": 60,
			"repayment_frequency": "Monthly",
			"rate_of_interest": 4.5
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Book Loan",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

C'est la soumission qui génère le `Loan Repayment Schedule` : un second nœud est donc généralement chaîné juste après.

```json
{
	"parameters": {
		"resource": "loan",
		"operation": "submit",
		"documentId": {
			"__rl": true,
			"mode": "name",
			"value": "={{ $json.name }}"
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Submit Loan",
	"position": [220, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

`rate_of_interest` est facultatif : Frappe le reprend du produit. Le renseigner ici permet d'enregistrer un taux négocié sur un prêt. `is_term_loan` et `repayment_schedule_type` ne sont *pas* exposés — qu'un prêt s'amortisse est une propriété de son `Loan Product`, pas du prêt.

Activez `auto_create_disbursement_on_loan_booking` dans les champs additionnels si vous voulez que Frappe crée et soumette lui-même le décaissement à la soumission. Laissez-le désactivé quand le prêt est versé en tranches.

### Workflow d'octroi complet

Six nœuds, de bout en bout : créer le prêt, le soumettre, décaisser, puis enregistrer la première échéance. À coller tel quel dans un canvas n8n.

```json
{
	"nodes": [
		{
			"parameters": {
				"resource": "loan",
				"operation": "create",
				"applicant_type": "Customer",
				"applicant": "CUST-2026-00012",
				"company": "Acme SAS",
				"loan_product": "CREDIT-AUTO-60",
				"additionalFields": {
					"loan_amount": 18000,
					"posting_date": "2026-08-01",
					"repayment_start_date": "2026-09-01",
					"repayment_method": "Repay Over Number of Periods",
					"repayment_periods": 60,
					"repayment_frequency": "Monthly"
				}
			},
			"type": "n8n-nodes-frappe-lending.frappeLending",
			"typeVersion": 1,
			"name": "1. Create Loan",
			"position": [0, 0],
			"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
		},
		{
			"parameters": {
				"resource": "loan",
				"operation": "submit",
				"documentId": {
					"__rl": true,
					"mode": "name",
					"value": "={{ $json.name }}"
				}
			},
			"type": "n8n-nodes-frappe-lending.frappeLending",
			"typeVersion": 1,
			"name": "2. Submit Loan",
			"position": [220, 0],
			"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
		},
		{
			"parameters": {
				"resource": "loanDisbursement",
				"operation": "create",
				"against_loan": {
					"__rl": true,
					"mode": "name",
					"value": "={{ $json.name }}"
				},
				"disbursement_date": "2026-08-02",
				"disbursed_amount": 18000,
				"additionalFields": {
					"mode_of_payment": "Wire Transfer",
					"reference_number": "VIR-20260802-4471"
				}
			},
			"type": "n8n-nodes-frappe-lending.frappeLending",
			"typeVersion": 1,
			"name": "3. Create Disbursement",
			"position": [440, 0],
			"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
		},
		{
			"parameters": {
				"resource": "loanDisbursement",
				"operation": "submit",
				"documentId": {
					"__rl": true,
					"mode": "name",
					"value": "={{ $json.name }}"
				}
			},
			"type": "n8n-nodes-frappe-lending.frappeLending",
			"typeVersion": 1,
			"name": "4. Submit Disbursement",
			"position": [660, 0],
			"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
		},
		{
			"parameters": {
				"resource": "loanRepayment",
				"operation": "create",
				"against_loan": {
					"__rl": true,
					"mode": "name",
					"value": "={{ $('2. Submit Loan').item.json.name }}"
				},
				"amount_paid": 337.42,
				"value_date": "2026-09-01T00:00:00",
				"additionalFields": { "repayment_type": "Normal Repayment" }
			},
			"type": "n8n-nodes-frappe-lending.frappeLending",
			"typeVersion": 1,
			"name": "5. Create Repayment",
			"position": [880, 0],
			"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
		},
		{
			"parameters": {
				"resource": "loanRepayment",
				"operation": "submit",
				"documentId": {
					"__rl": true,
					"mode": "name",
					"value": "={{ $json.name }}"
				}
			},
			"type": "n8n-nodes-frappe-lending.frappeLending",
			"typeVersion": 1,
			"name": "6. Submit Repayment",
			"position": [1100, 0],
			"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
		}
	],
	"connections": {
		"1. Create Loan": { "main": [[{ "node": "2. Submit Loan", "type": "main", "index": 0 }]] },
		"2. Submit Loan": { "main": [[{ "node": "3. Create Disbursement", "type": "main", "index": 0 }]] },
		"3. Create Disbursement": { "main": [[{ "node": "4. Submit Disbursement", "type": "main", "index": 0 }]] },
		"4. Submit Disbursement": { "main": [[{ "node": "5. Create Repayment", "type": "main", "index": 0 }]] },
		"5. Create Repayment": { "main": [[{ "node": "6. Submit Repayment", "type": "main", "index": 0 }]] }
	}
}
```

Deux points font tenir cet enchaînement :

- **Chaque création est suivie d'une soumission.** Les étapes 2, 4 et 6 ne sont pas de la finition : sans elles le prêt n'a pas d'échéancier, l'argent ne bouge pas, et le remboursement ne solde aucune échéance appelée. C'est de loin l'erreur la plus fréquente quand on pilote Frappe Lending via REST.
- **L'étape 5 remonte via `$('2. Submit Loan')`** plutôt que `$json.name`, parce qu'à ce stade `$json` porte le *décaissement*, pas le prêt. `Loan Repayment.against_loan` attend le prêt.

`repayment_start_date` est fixé à un mois après le décaissement, et le `value_date` du remboursement correspond à la première échéance. Lisez le montant réel de l'échéance dans le `Loan Repayment Schedule` généré plutôt que de coder `337.42` en dur — ou appelez **Loan Repayment Schedule → Simulate** avant toute création, pour chiffrer l'offre d'abord.

### Loan Disbursement — create

```json
{
	"parameters": {
		"resource": "loanDisbursement",
		"operation": "create",
		"against_loan": {
			"__rl": true,
			"mode": "name",
			"value": "ACC-LOAN-2026-00001"
		},
		"disbursement_date": "2026-08-02",
		"disbursed_amount": 18000,
		"additionalFields": {
			"bank_account": {
				"__rl": true,
				"mode": "name",
				"value": "Compte Jean Martin"
			},
			"mode_of_payment": "Wire Transfer",
			"reference_number": "VIR-20260802-4471",
			"reference_date": "2026-08-02"
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Disburse Loan",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

`company`, `applicant` et `applicant_type` sont `reqd` sur le doctype mais aussi read-only avec un `fetch_from` sur le prêt — Frappe les remplit, le nœud ne les demande donc pas. C'est `disbursement_date` qui fait courir les intérêts, pas la date de création du document.

Pensez à **Submit** : un décaissement en brouillon ne déplace aucun argent.

### Loan Repayment — create

```json
{
	"parameters": {
		"resource": "loanRepayment",
		"operation": "create",
		"against_loan": {
			"__rl": true,
			"mode": "name",
			"value": "ACC-LOAN-2026-00001"
		},
		"amount_paid": 337.42,
		"value_date": "2026-09-01T00:00:00",
		"additionalFields": {
			"repayment_type": "Normal Repayment",
			"mode_of_payment": "Wire Transfer",
			"reference_number": "VIR-20260901-8812",
			"reference_date": "2026-09-01"
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Record Repayment",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

Vous fournissez `amount_paid` ; c'est Frappe qui décide de sa ventilation entre pénalités, intérêts, frais et capital, en suivant la séquence d'imputation configurée sur le produit. Chacun de ces montants (`penalty_amount`, `interest_payable`, `principal_amount_paid`, `total_interest_paid`, la table `repayment_details`…) est read-only : le nœud ne les expose pas.

`value_date` est obligatoire et sans valeur par défaut dans le doctype — c'est la date utilisée pour le calcul des intérêts et par toutes les écritures générées. Donnez-lui la date à laquelle l'argent est réellement arrivé, pas celle de la saisie : `posting_date` est horodaté par le serveur au moment du traitement et n'est pas modifiable. `repayment_type` vaut `Normal Repayment` par défaut ; les vingt autres valeurs couvrent remises, capitalisations et transactions, et chacune génère des écritures entièrement différentes pour le même montant.

### Loan Demand — qui est en retard

```json
{
	"parameters": {
		"resource": "loanDemand",
		"operation": "getAll",
		"returnAll": true,
		"options": {
			"fields": "name,loan,applicant,demand_type,demand_date,demand_amount,outstanding_amount",
			"filters": "[[\"docstatus\",\"=\",1],[\"outstanding_amount\",\">\",0],[\"demand_date\",\"<\",\"2026-09-01\"]]",
			"sortField": "demand_date",
			"sortOrder": "asc"
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Overdue Demands",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

C'est le doctype à lire pour un workflow de relance, plutôt que le prêt lui-même : `Loan.days_past_due` est un simple compteur, alors que les échéances appelées disent *ce qui* est en retard — `demand_type` distingue `EMI`, `Penalty`, `Charges`, `BPI` et `Additional Interest`.

### Loan Repayment Schedule — récupérer l'échéancier actif

```json
{
	"parameters": {
		"resource": "loanRepaymentSchedule",
		"operation": "getAll",
		"returnAll": false,
		"limit": 1,
		"options": {
			"filters": "[[\"loan\",\"=\",\"ACC-LOAN-2026-00001\"],[\"status\",\"=\",\"Active\"]]"
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Active Schedule",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

Le filtre `status = Active` compte : chaque restructuration, tranche ou paiement anticipé marque l'échéancier précédent `Outdated` et en insère un nouveau, si bien qu'un prêt en accumule plusieurs au cours de sa vie. Enchaînez un **Get** sur le `name` obtenu pour lire les échéances elles-mêmes — Frappe ne renvoie pas la table enfant `repayment_schedule` dans une requête de liste.

### Loan Security — create

```json
{
	"parameters": {
		"resource": "loanSecurity",
		"operation": "create",
		"loan_security_code": "VEH-AB123CD",
		"loan_security_name": "Renault Clio 2024 – AB-123-CD",
		"loan_security_type": "Vehicle",
		"additionalFields": {
			"original_security_value": 21000,
			"haircut": 20
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Register Collateral",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

`haircut` et `loan_to_value_ratio` portent un `fetch_from` sur le type de garantie mais ne sont pas read-only : laissez-les vides pour hériter des valeurs du type, ou renseignez-les pour les surcharger sur ce bien précis. Rattacher la garantie à un prêt passe par un autre doctype — `Loan Security Assignment` — que ce nœud n'expose pas.

### Cancel

N'importe quelle resource soumettable, à partir de son identifiant de document :

```json
{
	"parameters": {
		"resource": "loanDisbursement",
		"operation": "cancel",
		"documentId": {
			"__rl": true,
			"mode": "name",
			"value": "LM-DIS-00001"
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Cancel Disbursement",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

Annuler contrepasse les écritures comptables du document. Frappe refuse lorsqu'un document ultérieur y est rattaché — annulez le remboursement avant le décaissement qu'il solde.

### Delete

```json
{
	"parameters": {
		"resource": "loanProduct",
		"operation": "delete",
		"documentId": {
			"__rl": true,
			"mode": "name",
			"value": "CREDIT-AUTO-60"
		}
	},
	"type": "n8n-nodes-frappe-lending.frappeLending",
	"typeVersion": 1,
	"name": "Delete Loan Product",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

Le nœud sort `{ "success": true, "doctype": "Loan Product", "name": "CREDIT-AUTO-60" }`. Frappe refuse de supprimer un document soumis, ainsi que tout document auquel un autre enregistrement est lié — annulez-le d'abord.

## Compatibilité

Testé de bout en bout avec **n8n 2.x** et **Frappe Framework 16**, avec **Frappe Lending 16** et ERPNext 16, sur un site réel.

Le nœud cible `version-16`. Il fonctionne aussi sur `version-15` — les endpoints REST, les transitions de `docstatus` et toutes les resources CRUD se comportent à l'identique — mais quatre points diffèrent, et ce sont les comportements de version-16 que le nœud retient désormais :

| | `version-15` | `version-16` |
| --- | --- | --- |
| `Loan Demand` | absent — la resource répond *DocType Loan Demand not found* | présent |
| `lending.api` (Simulate, Get Due Details, Apply Charge) | absent | présent |
| `Loan Application.status` | `allow_on_submit` — une demande soumise pouvait encore être approuvée | gelé à la soumission — **approuvez ou rejetez le brouillon** |
| `value_date` sur `Loan Repayment` / `Loan Write Off` | absent, `posting_date` portait la date comptable | obligatoire, et c'est lui qui date les écritures |

Le desk est par ailleurs passé de `/app/…` à `/desk/…` dans Frappe 16 — l'espace de travail des prêts est à `/desk/loans`. Cela ne concerne que les liens suivis dans un navigateur, pas les chemins REST appelés par le nœud.

ERPNext est requis : Frappe Lending est bâti dessus, et chaque écriture générée par l'application atterrit dans le plan comptable d'ERPNext. `Customer`, `Company`, `Account`, `Cost Center`, `Mode of Payment` et `Bank Account` — auxquels ce nœud fait tous référence — viennent d'ERPNext, pas de l'application `lending`.

Un site sous ERPNext v13, avant l'extraction du module de crédit, ne fonctionne **pas** : les doctypes s'appelaient autrement à l'époque (`Loan Type` plutôt que `Loan Product`) et plusieurs champs écrits par ce nœud n'existaient pas.

Sur version-16, un `Loan Product` ne peut pas être créé sans ses **séquences d'imputation** — l'ordre dans lequel un encaissement s'impute sur la pénalité, l'intérêt, le capital et les frais. Elles ne portent pas d'indicateur `reqd`, donc rien dans le schéma ne les annonce, mais l'application les valide en Python et refuse l'insertion avec *Collection Offset Sequence For Standard Asset is mandatory*. Créez d'abord un `Loan Demand Offset Order`, puis passez-le aux quatre champs **Collection Offset Sequence** (ou posez une valeur par défaut sur la `Company`).

## Ressources

- [Documentation n8n sur les nœuds communautaires](https://docs.n8n.io/integrations/#community-nodes)
- [Documentation de l'API REST Frappe](https://docs.frappe.io/framework/user/en/api/rest)
- [Sources de Frappe Lending](https://github.com/frappe/lending)
- [Architecture du credential partagé](docs/CREDENTIALS.md)

## Historique des versions

### 0.1.0

Version initiale. Nœud Frappe Lending avec les resources Loan Product, Loan Application, Loan, Loan Disbursement, Loan Repayment, Loan Write Off, Loan Security, Loan Repayment Schedule, Loan Interest Accrual et Loan Demand, les transitions de `docstatus` Submit/Cancel, le workflow d'approbation Approve/Reject des demandes, et le credential partagé `frappeApi`.

## Développement

```bash
npm install
npm run build     # compile vers dist/ et copie les icônes
npm run dev       # boucle de développement avec un n8n local
npm run lint      # la même commande que la CI
npm run lint:fix
```

Il n'y a aucun runner de test dans ce dépôt. Vérifiez vos changements avec `npm run build` puis un chargement réel dans n8n.

Voir [AGENTS.md](AGENTS.md) pour le guide complet du contributeur.
