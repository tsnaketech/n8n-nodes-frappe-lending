# n8n-nodes-frappe-lending

n8n Community-Node-Paket für [Frappe Lending](https://github.com/frappe/lending), das auf ERPNext aufbauende Kreditverwaltungssystem. Es steuert den gesamten Lebenszyklus eines Kredits — Produkte, Anträge, Kredite, Auszahlungen, Rückzahlungen, Abschreibungen und Sicherheiten — direkt aus deinen n8n-Workflows.

[n8n](https://n8n.io/) ist eine Workflow-Automatisierungsplattform unter [Fair-Code-Lizenz](https://docs.n8n.io/reference/license/).

Weitere Sprachen: [English](README.md) · [Français](README.fr.md) · [Español](README.es.md)

[Installation](#installation)
[Credentials](#credentials)
[Operationen](#operationen)
[Verwendung](#verwendung)
[Kompatibilität](#kompatibilität)
[Ressourcen](#ressourcen)
[Versionsverlauf](#versionsverlauf)
[Entwicklung](#entwicklung)

## Installation

Folge der [Installationsanleitung](https://docs.n8n.io/integrations/community-nodes/installation/) in der n8n-Dokumentation zu Community-Nodes, mit `n8n-nodes-frappe-lending` als Paketnamen.

**Selbst gehostet, über die n8n-Oberfläche** — gehe zu **Settings > Community nodes > Install**, gib `n8n-nodes-frappe-lending` ein und bestätige.

**Selbst gehostet, manuell:**

```bash
cd ~/.n8n/custom
npm install n8n-nodes-frappe-lending
```

Starte n8n neu und suche im Node-Panel nach „Frappe Lending".

## Credentials

Dieses Paket verwendet einen einzigen Credential-Typ, **Frappe API** (`frappeApi`) — denselben wie die Nodes Frappe CRM, Frappe Helpdesk und Frappe HR. Ist er bereits konfiguriert, kann der Frappe-Lending-Node ihn direkt auswählen.

### API-Schlüssel in Frappe erzeugen

1. Öffne auf deiner Frappe-Site den Benutzer, in dessen Namen n8n handeln soll (`/desk/user`).
2. Scrolle zu **Settings > API Access** und klicke auf **Generate Keys**.
3. Kopiere das **API Secret** — es wird nur einmal angezeigt — sowie den **API Key** auf dem Benutzerdokument.

Der n8n-Node handelt **als** dieser Benutzer und erbt damit dessen Rollen und Berechtigungen. Schlägt ein Aufruf mit einem Berechtigungsfehler fehl, prüfe die Rollen auf dem Doctype statt das Credential.

### Credential ausfüllen

| Feld       | Beispiel                        | Hinweise                                                            |
| ---------- | ------------------------------- | ------------------------------------------------------------------- |
| Site URL   | `https://meine-site.frappe.cloud` | Site-Wurzel. Ein abschließendes `/app` oder `/` wird automatisch entfernt |
| API Key    | `a1b2c3d4e5f6g7h`               |                                                                     |
| API Secret | `s1e2c3r4e5t6`                  | Von n8n verschlüsselt gespeichert                                   |

Anfragen werden mit dem Header `Authorization: token {apiKey}:{apiSecret}` authentifiziert. **Test** prüft die Verbindung: der Aufruf geht an `/api/method/frappe.auth.get_logged_user` und schlägt fehl, wenn die Site als `Guest` antwortet — genau das gibt Frappe zurück, wenn die Schlüssel nicht erkannt werden.

### Ein Credential für alle Frappe-Nodes

`frappeApi` ist bewusst **nicht** kreditspezifisch. Frappe authentifiziert einen *Benutzer auf einer Site*, keine Anwendung: derselbe API-Schlüssel gilt für Frappe Lending, Frappe CRM, Frappe Helpdesk und Frappe HR, die auf derselben Site leben und denselben `/api`-Endpoint teilen.

Lege ein Credential pro *Site* an („Frappe – prod", „Frappe – staging"), nicht pro Anwendung. Siehe [docs/CREDENTIALS.md](docs/CREDENTIALS.md) für die vollständige Architektur, die Liste der konsumierenden Nodes und die Frappe-Rollen, die jede Operation benötigt.

## Operationen

| Resource                | Frappe-Doctype            | Operationen                                                                   |
| ----------------------- | ------------------------- | ----------------------------------------------------------------------------- |
| Loan Product            | `Loan Product`            | Create, Get, Get Many, Update, Delete                                          |
| Loan Application        | `Loan Application`        | Create, Get, Get Many, Update, Delete, Submit, Cancel, **Approve**, **Reject** |
| Loan                    | `Loan`                    | Create, Get, Get Many, Update, Delete, Submit, Cancel, **Get Due Details**, **Apply Charge**, **Request Closure** |
| Loan Disbursement       | `Loan Disbursement`       | Create, Get, Get Many, Update, Delete, Submit, Cancel                          |
| Loan Repayment          | `Loan Repayment`          | Create, Get, Get Many, Update, Delete, Submit, Cancel                          |
| Loan Write Off          | `Loan Write Off`          | Create, Get, Get Many, Update, Delete, Submit, Cancel                          |
| Loan Security           | `Loan Security`           | Create, Get, Get Many, Update, Delete                                          |
| Loan Repayment Schedule | `Loan Repayment Schedule` | Get, Get Many, **Simulate** — kein Schreiben                                   |
| Loan Interest Accrual   | `Loan Interest Accrual`   | Get, Get Many — nur lesend                                                     |
| Loan Demand             | `Loan Demand`             | Get, Get Many — nur lesend                                                     |

Alle Operationen laufen über die Standard-REST-API von Frappe unter `/api/resource/{doctype}` mit `GET`, `POST`, `PUT` und `DELETE`. Submit, Cancel, Approve und Reject rufen zusätzlich `/api/method/frappe.client.submit` bzw. `/api/method/frappe.client.cancel` auf. Simulate, Get Due Details, Apply Charge und Request Closure rufen die eigenen Whitelist-Methoden der `lending`-App auf — siehe unten.

Die Doctype-Namen wurden gegen [github.com/frappe/lending](https://github.com/frappe/lending) geprüft, Verzeichnis `lending/loan_management/doctype/`.

> **`Loan Type` heißt jetzt `Loan Product`.**
> Der Doctype wurde umbenannt, als das Kreditmodul aus ERPNext in eine eigene App ausgelagert wurde. Tutorials und die ERPNext-v13-Dokumentation sagen weiterhin `Loan Type`, und `/api/resource/Loan Type` liefert auf einer aktuellen Site 404. Zwei Sicherheiten-Doctypes wurden gleichzeitig umbenannt: `Loan Security Pledge` → `Loan Security Assignment` und `Loan Security Unpledge` → `Loan Security Release`.

> **Loan Repayment Schedule, Loan Interest Accrual und Loan Demand sind bewusst nur lesend.**
> Alle drei werden von der Anwendung **erzeugt**: der Tilgungsplan bei der **Auszahlung** eines Kredits (und bei jeder Umschuldung, Tranche oder Sondertilgung neu), die Zinsabgrenzungen vom geplanten Job hinter `Process Loan Interest Accrual`, die Forderungen von `Process Loan Demand`. Jeder Betrag darin wird aus dem Kredit, seinem Tilgungsplan und seiner Abgrenzungshistorie neu berechnet, und jedes Dokument bucht seinen eigenen Journaleintrag. Eines davon per REST zu schreiben würde entweder vom nächsten geplanten Lauf überschrieben oder das Hauptbuch des Kredits mit seinen eigenen Kindtabellen in Widerspruch bringen.

### Die eigenen Business-Endpoints der App

Über die REST-Resources hinaus stellt die `lending`-App einige eigene Methoden auf die Whitelist. Vier davon sind als Operationen enthalten, weil sie leisten, was `/api/resource` nicht ausdrücken kann:

| Operation                                   | Frappe-Methode                                                    | Was sie tut                                                                |
| ------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Loan Repayment Schedule → **Simulate**      | `lending.api.get_repayment_schedule`                              | Baut einen Plan im Speicher und liefert die Raten — **es wird nichts angelegt** |
| Loan → **Get Due Details**                  | `lending.api.get_due_details`                                     | Was zu einem Stichtag geschuldet wird: Tilgung, Zinsen, Verzug, Gebühren   |
| Loan → **Apply Charge**                     | `lending.api.apply_charge`                                        | Bucht eine Gebühr und erzeugt die passende `Loan Demand`                   |
| Loan → **Request Closure**                  | `lending.…doctype.loan.loan.request_loan_closure`                 | Schließt einen getilgten Kredit oder markiert ihn `Loan Closure Requested` |

**Simulate** ist die Wahl fürs Kalkulieren: sie nimmt Produkt, Betrag, Zinssatz und Laufzeit und liefert ein n8n-Item pro Rate — ohne `Loan`, ohne `Loan Application`, ohne jedes Dokument. **Get Due Details** beantwortet die Inkassofrage in einem Aufruf, statt `Loan Demand`-Zeilen durchzublättern und selbst zu summieren.

Zwei weitere Methoden, `make_loan_disbursement` und `make_repayment_entry`, werden bewusst **nicht** genutzt. Sie füllen nur einen Entwurf aus dem Kredit vor — das tut `POST /api/resource` bereits und bietet dabei mehr Felder — und `make_loan_disbursement` setzt `disbursement_date` aus seinem `posting_date`-Argument und umgekehrt, sodass beide Daten vertauscht herauskommen. Das Dokument direkt anzulegen erbt diesen Fehler nicht.

### Submittable Doctypes und `docstatus`

Alle Doctypes dieses Nodes außer `Loan Product` und `Loan Security` sind in Frappe **submittable**: sie tragen einen `docstatus` von `0` (Entwurf), `1` (submitted) oder `2` (storniert).

Das wiegt hier schwerer als in einem CRM- oder HR-Node, denn **ein Buchhaltungsdokument im Entwurf tut nichts**. `POST /api/resource/Loan Disbursement` legt einen Datensatz an; es bewegt kein Geld, bucht nichts ins Hauptbuch und erzeugt keinen Tilgungsplan. Eine `Loan Repayment` im Entwurf tilgt keine Forderung. Create ist damit nur die halbe Operation.

Deshalb bietet dieser Node **Submit** und **Cancel** neben dem CRUD an:

- **Submit** liest das Dokument zurück, verweigert deutlich, wenn es bereits submitted oder storniert ist, und ruft dann `frappe.client.submit`. Dieses Zurücklesen ist nicht optional: `frappe.client.submit` nimmt ein ganzes Dokument entgegen, weil es serverseitig `frappe.get_doc(doc)` aufruft — das baut ein Objekt aus dem übergebenen Dict, statt eines zu laden.
- **Cancel** prüft, dass das Dokument submitted ist, und ruft dann `frappe.client.cancel`. Stornieren macht die Hauptbuchbuchungen des Dokuments rückgängig, und Frappe verweigert es, wenn ein späteres Dokument davon abhängt — eine Auszahlung lässt sich nicht stornieren, solange eine Rückzahlung darauf sitzt. Dieser Fehler wird unverändert durchgereicht.

Frappe verweigert außerdem das *Bearbeiten* eines submitteten Dokuments: **Update** auf einem Datensatz mit `docstatus: 1` schlägt für jedes Feld fehl, das nicht `allow_on_submit` trägt. Bei einem `Loan` sind das Freeze Account, Freeze Date, Manual NPA, Unmark NPA und die drei „Line of Credit"-Limitfelder; bei einer `Loan Repayment` nur Manual Remarks. Für alles andere in Frappe stornieren und amendieren.

### Kreditantrag genehmigen / ablehnen

`Loan Application.status` ist ein `Select`-Feld (`Open`, `Approved`, `Rejected`) mit **permlevel 1** — es zu schreiben verlangt eine Rolle mit Permlevel-1-Zugriff, typischerweise `Loan Manager`.

Der Node macht daher, in dieser Reihenfolge:

1. ein `GET` des Dokuments, um den aktuellen `docstatus` zu lesen;
2. eine deutliche Ablehnung, wenn es bereits submitted oder storniert ist — Frappe friert diese Zustände ein, und die Lösung heißt Cancel + Amend, nicht stilles Scheitern;
3. das Setzen von `status` auf `Approved` oder `Rejected`;
4. ein `POST /api/method/frappe.client.submit` mit dem resultierenden Dokument, das in einem Durchgang speichert *und* submittet.

Die Option **Submit** (standardmäßig aktiv) steuert Schritt 4. Ein genehmigter Antrag wird erst nach dem Submit zu einem `Loan`, das Abschalten lässt die Kreditvergabe also auf halbem Weg stehen — tu das nur, wenn eine spätere Stufe deines Workflows das Submit übernimmt.

### Was dieser Node nicht abdeckt

Bewusste Lücken in 0.1.0, alle über die Frappe-Oberfläche oder den HTTP-Request-Node machbar:

- **Sicherheiten über das Register hinaus.** `Loan Security` (der verpfändbare Vermögenswert) ist enthalten; `Loan Security Type`, `Loan Security Price`, `Loan Security Assignment` und `Loan Security Release` nicht. Eine Sicherheit einem Kredit zuzuordnen passiert also weiterhin in Frappe.
- **Kindtabellen.** `Loan Application.proposed_pledges`, `documents` und `co_applicants` sowie die Gebührentabellen sind nicht enthalten. Frappe validiert sie gegen mehrere weitere Doctypes, und eine teilweise gefüllte Zeile wird auf eine Weise abgelehnt, die sich aus einem Workflow heraus schwer erklären lässt.
- **Umschuldungen, Rückerstattungen und Anpassungen.** `Loan Restructure`, `Loan Refund`, `Loan Adjustment` und `Loan Balance Adjustment` sind Ausnahmen im Lebenszyklus mit eigenen Validierungsketten.
- **Die Stapelverarbeitungen.** `Process Loan Interest Accrual`, `Process Loan Demand` und `Process Loan Security Shortfall` sind geplante Jobs. Sie aus einem Workflow anzustoßen ist möglich, aber selten sinnvoll — sie laufen bereits im Scheduler von Frappe.

### Optionen von Get Many

| Option             | Entspricht                        | Hinweise                                                     |
| ------------------ | --------------------------------- | ------------------------------------------------------------ |
| Return All         | Auto-Pagination über `limit_start` | Holt 100 Datensätze pro Anfrage bis zur letzten Seite        |
| Limit              | `limit_page_length`               | Wird verwendet, wenn Return All aus ist                      |
| Offset             | `limit_start`                     | Wird ignoriert, wenn Return All an ist                       |
| Fields             | `fields`                          | Kommagetrennt oder JSON-Array. Standard `["*"]`               |
| Filters (JSON)     | `filters`                         | Frappe-Filtersyntax                                          |
| Or Filters (JSON)  | `or_filters`                      | Gleiche Syntax, mit OR verknüpft                             |
| Sort Field / Order | `order_by`                        | z. B. `modified desc`                                         |

Frappe liefert nur die Spalte `name`, wenn `fields` nicht angegeben ist; der Node setzt daher `["*"]` als Standard, um das vollständige Dokument zurückzugeben.

Filter akzeptieren beide Frappe-Formen — ein Objekt für einfache Gleichheit oder ein Array aus Tripeln für Operatoren:

```json
{ "status": "Disbursed" }
```

```json
[["docstatus", "=", 1], ["days_past_due", ">", 30]]
```

Beachte: Frappe liefert in einer Listenabfrage **keine** Kindtabellen. Um die Raten eines `Loan Repayment Schedule` zu lesen, nimm **Get** auf einen einzelnen Tilgungsplan statt **Get Many** mit einer `fields`-Liste.

### Datumsangaben

Frappe speichert **naive** Datetimes, interpretiert in der Zeitzone der Site (**Settings > System Settings > Time Zone**). Der Node konvertiert Werte mit Zeitzone — das, was der n8n-Datepicker erzeugt, etwa `2026-08-15T09:00:00+02:00` oder `...Z` — in die **Zeitzone des n8n-Workflows** und reicht Werte ohne Zeitzone unverändert durch.

`Date`-Felder werden als `YYYY-MM-DD` gesendet, `Datetime`-Felder als `YYYY-MM-DD HH:mm:ss`. Halte die Zeitzone deines n8n-Workflows und die deiner Frappe-Site gleich, sonst landet eine um 09:00 erfasste Rückzahlung zu einer anderen Stunde — und bei einem Kredit ist eine Stunde nicht kosmetisch: das Valutadatum ist die Grundlage der Zinsabgrenzung.

**Derselbe Feldname hat hier nicht immer denselben Typ.** `posting_date` ist ein `Date` bei `Loan` und `Loan Application`, aber ein `Datetime` bei `Loan Repayment`, `Loan Demand`, `Loan Interest Accrual` und `Loan Repayment Schedule`. `value_date` ist ein `Datetime` bei `Loan Repayment` und ein `Date` bei `Loan Write Off`. Der Node indiziert seine Datumsbehandlung deshalb pro *Resource* und nicht allein über den Feldnamen — siehe `DATE_FIELD_KINDS` in `nodes/FrappeLending/types.ts`.

**`posting_date` ist bei `Loan Repayment` und `Loan Write Off` nicht schreibbar, und der Node bietet es nicht an.** Beide Doctypes markieren es als `reqd`, was in die Irre führt: ihr `validate()` setzt `self.posting_date = get_datetime()` bedingungslos, jeder gesendete Wert wird also durch den Zeitpunkt der Verarbeitung ersetzt. Maßgeblich ist `value_date` — `loan_repayment.py` übergibt `posting_date=self.value_date` an jede erzeugte Buchung.

### Fehlerbehandlung

Frappe meldet Fehler in einem Feld `_server_messages`, das JSON *innerhalb* von JSON enthält, oft mit HTML-Markup. Der Node packt das aus und zeigt die eigentliche Meldung — du bekommst `Sanctioned Amount limit crossed for Loan Product CREDIT-AUTO-60` statt `Request failed with status code 417`. Fällt das aus, greift er auf das Feld `exception` und dann auf den HTTP-Status zurück.

`401`- und `403`-Antworten tragen einen zusätzlichen Hinweis auf die Frappe-Rolle statt auf das Credential, weil das fast immer die Ursache ist.

## Verwendung

Jedes Beispiel unten ist ein Node, den du in einen n8n-Workflow einfügen kannst. Ersetze den `credentials`-Block durch dein eigenes Credential.

### Link-Felder

Felder, die auf einen anderen Frappe-Datensatz zeigen, sind Auswahlfelder statt Freitext. Zwei
Formen, je nachdem was das Ziel-Doctype enthält:

- **Eine durchsuchbare Liste** für alles, was im Tagesgeschäft wächst — Darlehen, Konten,
  Auszahlungen. Gefiltert wird auf Frappe-Seite, 50 Zeilen pro Seite, und die Liste zeigt eine
  lesbare Bezeichnung neben der Kennung: `ACC-LOAN-2026-00001 — Acme Corp`. Jedes behält einen Tab
  **By Name** für einen wörtlichen Wert oder einen Ausdruck.
- **Eine Auswahlliste** für die Konfigurations-Doctypes, die eine Administration pflegt —
  Darlehensprodukte, Kostenstellen, Zahlungsarten. n8n beschriftet sie mit `… Name or ID`.

Ein Auswahlfeld blockiert nie: Lässt sich die Liste nicht lesen, nimmt der manuelle Modus weiterhin
die Kennung an. Ein durchsuchbares Feld wird als `{ "__rl": true, "mode": …, "value": … }`
gespeichert — daher die ausgeschriebene Form in den Beispielen.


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

`product_code` wird zur Dokument-ID (`autoname: field:product_code`) und ist damit das, was jeder spätere Node als **Loan Product** übergibt. Die Kontofelder sind Links auf `Account`-Datensätze aus ERPNext: gib den `name` des Kontos an, inklusive Firmenkürzel.

Nur die Konten, die ein Workflow realistischerweise setzt, sind enthalten. Der Doctype trägt rund zwanzig weitere — Zwischen-, Abgrenzungs-, Erlass- und Zusatzzinskonten sowie die vier Verrechnungsreihenfolgen. Das ist Kontenplan-Verkabelung: einmal in der Frappe-Oberfläche einrichten.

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

Der Datensatz entsteht als Entwurf mit Status `Open`. `rate_of_interest`, `total_payable_amount` und `maximum_loan_amount` sind nicht enthalten: der Doctype markiert sie als read-only und Frappe berechnet sie aus dem Produkt.

Frappe macht `applicant_email_address` und `applicant_phone_number` verpflichtend, wenn `applicant_type` den Wert `Customer` hat.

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

**Reject** ist derselbe Node mit `"operation": "reject"`; er setzt den Status auf `Rejected` und submittet identisch — ein abgelehnter Antrag ist ein submittetes Dokument, kein gelöschtes.

Die Ausgabe ist das vollständige submittete Dokument inklusive `docstatus`, sodass ein nachgelagerter Node darauf verzweigen kann.

### Loan — create, dann submit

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

Erst das Submit erzeugt den `Loan Repayment Schedule`, deshalb hängt man üblicherweise direkt einen zweiten Node an:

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

`rate_of_interest` ist optional: Frappe holt ihn aus dem Produkt. Ihn hier zu setzen ist der Weg, einen ausgehandelten Zins auf einem einzelnen Kredit festzuhalten. `is_term_loan` und `repayment_schedule_type` sind *nicht* enthalten — ob ein Kredit tilgt, ist eine Eigenschaft seines `Loan Product`, nicht des Kredits.

Setze `auto_create_disbursement_on_loan_booking` in den zusätzlichen Feldern, wenn Frappe die Auszahlung beim Submit selbst anlegen und submitten soll. Lass es aus, wenn der Kredit in Tranchen ausgezahlt wird.

### Vollständiger Kreditvergabe-Workflow

Sechs Nodes, von Anfang bis Ende: Kredit anlegen, submitten, auszahlen und die erste Rate erfassen. So wie er ist in ein n8n-Canvas einfügbar.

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

Zwei Dinge tragen diese Kette:

- **Auf jedes Create folgt ein Submit.** Die Schritte 2, 4 und 6 sind kein Feinschliff: ohne sie hat der Kredit keinen Tilgungsplan, es fließt kein Geld, und die Rückzahlung tilgt keine Forderung. Das ist mit Abstand der häufigste Fehler beim Steuern von Frappe Lending über REST.
- **Schritt 5 greift mit `$('2. Submit Loan')` zurück** statt mit `$json.name`, weil `$json` dort die *Auszahlung* enthält, nicht den Kredit. `Loan Repayment.against_loan` erwartet den Kredit.

`repayment_start_date` liegt einen Monat nach der Auszahlung, und `value_date` der Rückzahlung trifft die erste Rate. Lies den tatsächlichen Ratenbetrag aus dem erzeugten `Loan Repayment Schedule`, statt `337.42` fest zu verdrahten — oder rufe vorab **Loan Repayment Schedule → Simulate** auf, um den Kredit erst zu kalkulieren.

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

`company`, `applicant` und `applicant_type` sind im Doctype `reqd`, aber zugleich read-only mit einem `fetch_from` auf den Kredit — Frappe füllt sie selbst, der Node fragt sie deshalb nicht ab. `disbursement_date` ist es, was die Zinsen laufen lässt, nicht das Erstellungsdatum des Dokuments.

Denk an **Submit**: eine Auszahlung im Entwurf bewegt kein Geld.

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

Du lieferst `amount_paid`; Frappe entscheidet über die Aufteilung auf Verzugsgebühren, Zinsen, Gebühren und Tilgung — entlang der auf dem Produkt konfigurierten Verrechnungsreihenfolge. Jeder dieser Beträge (`penalty_amount`, `interest_payable`, `principal_amount_paid`, `total_interest_paid`, die Tabelle `repayment_details` …) ist read-only, der Node bietet sie deshalb nicht an.

`value_date` ist Pflicht und hat im Doctype keinen Standardwert — es ist das Datum, mit dem die Zinsberechnung und jede erzeugte Buchung arbeiten. Gib das Datum an, an dem das Geld tatsächlich eingegangen ist, nicht das der Erfassung: `posting_date` stempelt der Server mit dem Zeitpunkt der Verarbeitung, es lässt sich nicht setzen. `repayment_type` steht standardmäßig auf `Normal Repayment`; die übrigen zwanzig Werte decken Erlasse, Kapitalisierungen und Vergleiche ab, und jeder erzeugt für denselben Betrag völlig andere Buchungen.

### Loan Demand — wer ist im Verzug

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

Das ist der Doctype für einen Mahnworkflow, nicht der Kredit selbst: `Loan.days_past_due` ist ein einzelner Zähler, während die Forderungen sagen, *was* überfällig ist — `demand_type` trennt `EMI` von `Penalty`, `Charges`, `BPI` und `Additional Interest`.

### Loan Repayment Schedule — den aktiven Plan holen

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

Der Filter auf `status = Active` ist wichtig: jede Umschuldung, Tranche oder Sondertilgung markiert den vorherigen Plan als `Outdated` und legt einen neuen an, sodass ein Kredit im Lauf seines Lebens mehrere ansammelt. Häng ein **Get** auf den resultierenden `name` an, um die Raten selbst zu lesen — Frappe liefert die Kindtabelle `repayment_schedule` in einer Listenabfrage nicht mit.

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

`haircut` und `loan_to_value_ratio` tragen ein `fetch_from` auf den Sicherheitentyp, sind aber nicht read-only: leer lassen übernimmt die Werte des Typs, ausfüllen überschreibt sie für genau diesen Vermögenswert. Die Sicherheit einem Kredit zuzuordnen läuft über einen eigenen Doctype — `Loan Security Assignment` —, den dieser Node nicht anbietet.

### Cancel

Jede submittable Resource, anhand ihrer Dokument-ID:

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

Stornieren macht die Buchungen des Dokuments rückgängig. Frappe verweigert es, wenn ein späteres Dokument darauf verweist — storniere die Rückzahlung vor der Auszahlung, die sie bedient.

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

Der Node gibt `{ "success": true, "doctype": "Loan Product", "name": "CREDIT-AUTO-60" }` aus. Frappe weigert sich, ein submittetes Dokument zu löschen, ebenso jedes Dokument, auf das ein anderer Datensatz verweist — storniere es zuerst.

## Kompatibilität

Durchgängig getestet mit **n8n 2.x** und **Frappe Framework 16**, mit **Frappe Lending 16** und ERPNext 16, auf einer echten Site.

Der Node zielt auf `version-16`. Er läuft auch auf `version-15` — die REST-Endpoints, die `docstatus`-Übergänge und alle CRUD-Resources verhalten sich identisch — aber vier Dinge unterscheiden sich, und der Node setzt jeweils das Verhalten von version-16 voraus:

| | `version-15` | `version-16` |
| --- | --- | --- |
| `Loan Demand` | fehlt — die Resource antwortet *DocType Loan Demand not found* | vorhanden |
| `lending.api` (Simulate, Get Due Details, Apply Charge) | fehlt | vorhanden |
| `Loan Application.status` | `allow_on_submit` — ein eingereichter Antrag ließ sich noch genehmigen | beim Submit eingefroren — **Entwurf genehmigen oder ablehnen** |
| `value_date` bei `Loan Repayment` / `Loan Write Off` | fehlt, `posting_date` trug das Buchungsdatum | Pflicht, und es datiert die Buchungen |

Außerdem ist der Desk in Frappe 16 von `/app/…` nach `/desk/…` umgezogen — der Kredit-Workspace liegt unter `/desk/loans`. Das betrifft nur Links, die du im Browser öffnest, nicht die REST-Pfade, die der Node aufruft.

ERPNext ist erforderlich: Frappe Lending baut darauf auf, und jede Buchung der Anwendung landet im Kontenplan von ERPNext. `Customer`, `Company`, `Account`, `Cost Center`, `Mode of Payment` und `Bank Account` — auf die dieser Node allesamt verlinkt — stammen aus ERPNext, nicht aus der `lending`-App.

Eine Site mit ERPNext v13, vor der Auslagerung des Kreditmoduls, funktioniert **nicht**: die Doctypes hießen damals anders (`Loan Type` statt `Loan Product`) und mehrere Felder, die dieser Node schreibt, gab es noch nicht.

Unter version-16 lässt sich ein `Loan Product` nicht ohne seine **Verrechnungsreihenfolgen** anlegen — die Reihenfolge, in der ein Zahlungseingang auf Verzugsgebühr, Zins, Kapital und Gebühren angerechnet wird. Sie tragen kein `reqd`-Flag, im Schema kündigt sie also nichts an, aber die App prüft sie in Python und verweigert das Insert mit *Collection Offset Sequence For Standard Asset is mandatory*. Lege zuerst eine `Loan Demand Offset Order` an und übergib sie an die vier **Collection Offset Sequence**-Felder (oder hinterlege einen Standard an der `Company`).

## Ressourcen

- [n8n-Dokumentation zu Community-Nodes](https://docs.n8n.io/integrations/#community-nodes)
- [Dokumentation der Frappe-REST-API](https://docs.frappe.io/framework/user/en/api/rest)
- [Quellcode von Frappe Lending](https://github.com/frappe/lending)
- [Architektur des geteilten Credentials](docs/CREDENTIALS.md)

## Versionsverlauf

### 0.1.0

Erstes Release. Frappe-Lending-Node mit den Resources Loan Product, Loan Application, Loan, Loan Disbursement, Loan Repayment, Loan Write Off, Loan Security, Loan Repayment Schedule, Loan Interest Accrual und Loan Demand, den `docstatus`-Übergängen Submit/Cancel, dem Approve/Reject-Workflow für Anträge und dem geteilten Credential `frappeApi`.

## Entwicklung

```bash
npm install
npm run build     # kompiliert nach dist/ und kopiert die Icons
npm run dev       # Entwicklungsschleife gegen ein lokales n8n
npm run lint      # derselbe Befehl, den die CI ausführt
npm run lint:fix
```

In diesem Repository gibt es keinen Test-Runner. Prüfe Änderungen mit `npm run build` und anschließend einem echten Laden in n8n.

Siehe [AGENTS.md](AGENTS.md) für den vollständigen Contributor-Guide.
