# n8n-nodes-frappe-lending

Paquete de nodos comunitarios de n8n para [Frappe Lending](https://github.com/frappe/lending), el sistema de gestión de préstamos construido sobre ERPNext. Permite gobernar todo el ciclo de vida de un préstamo — productos, solicitudes, préstamos, desembolsos, amortizaciones, quitas y garantías — desde tus workflows de n8n.

[n8n](https://n8n.io/) es una plataforma de automatización de workflows con [licencia fair-code](https://docs.n8n.io/reference/license/).

Otros idiomas: [English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md)

[Instalación](#instalación)
[Credenciales](#credenciales)
[Operaciones](#operaciones)
[Uso](#uso)
[Compatibilidad](#compatibilidad)
[Recursos](#recursos)
[Historial de versiones](#historial-de-versiones)
[Desarrollo](#desarrollo)

## Instalación

Sigue la [guía de instalación](https://docs.n8n.io/integrations/community-nodes/installation/) de la documentación de nodos comunitarios de n8n, usando `n8n-nodes-frappe-lending` como nombre de paquete.

**Autoalojado, desde la interfaz de n8n** — ve a **Settings > Community nodes > Install**, escribe `n8n-nodes-frappe-lending` y confirma.

**Autoalojado, manualmente:**

```bash
cd ~/.n8n/custom
npm install n8n-nodes-frappe-lending
```

Reinicia n8n y busca «Frappe Lending» en el panel de nodos.

## Credenciales

Este paquete usa un único tipo de credencial, **Frappe API** (`frappeApi`) — el *mismo* que los nodos Frappe CRM, Frappe Helpdesk y Frappe HR. Si ya lo tienes configurado, el nodo Frappe Lending puede seleccionarlo directamente.

### Generar las claves de API en Frappe

1. En tu sitio Frappe, abre el usuario en cuyo nombre debe actuar n8n (`/desk/user`).
2. Baja hasta **Settings > API Access** y pulsa **Generate Keys**.
3. Copia el **API Secret** — solo se muestra una vez — y la **API Key** visible en la ficha del usuario.

El nodo de n8n actúa **como** ese usuario, así que hereda sus roles y permisos. Si una llamada falla por permisos, revisa los roles sobre el doctype antes que la credencial.

### Rellenar la credencial

| Campo      | Ejemplo                        | Notas                                                          |
| ---------- | ------------------------------ | -------------------------------------------------------------- |
| Site URL   | `https://mi-sitio.frappe.cloud` | Raíz del sitio. Un `/app` o `/` final se elimina automáticamente |
| API Key    | `a1b2c3d4e5f6g7h`              |                                                                 |
| API Secret | `s1e2c3r4e5t6`                 | n8n lo almacena cifrado                                         |

Las peticiones se autentican con la cabecera `Authorization: token {apiKey}:{apiSecret}`. Usa **Test** para validar la conexión: llama a `/api/method/frappe.auth.get_logged_user` y falla si el sitio responde como `Guest`, que es lo que devuelve Frappe cuando no reconoce las claves.

### Una sola credencial para todos los nodos Frappe

`frappeApi` no es, deliberadamente, específico de préstamos. Frappe autentica a un *usuario en un sitio*, no a una aplicación: la misma clave de API vale para Frappe Lending, Frappe CRM, Frappe Helpdesk y Frappe HR, que viven en el mismo sitio y comparten el mismo endpoint `/api`.

Crea una credencial por *sitio* («Frappe – prod», «Frappe – staging»), no una por aplicación. Consulta [docs/CREDENTIALS.md](docs/CREDENTIALS.md) para la arquitectura completa, la lista de nodos consumidores y los roles de Frappe que necesita cada operación.

## Operaciones

| Resource                | Doctype de Frappe         | Operaciones                                                                   |
| ----------------------- | ------------------------- | ----------------------------------------------------------------------------- |
| Loan Product            | `Loan Product`            | Create, Get, Get Many, Update, Delete                                          |
| Loan Application        | `Loan Application`        | Create, Get, Get Many, Update, Delete, Submit, Cancel, **Approve**, **Reject** |
| Loan                    | `Loan`                    | Create, Get, Get Many, Update, Delete, Submit, Cancel, **Get Due Details**, **Apply Charge**, **Request Closure** |
| Loan Disbursement       | `Loan Disbursement`       | Create, Get, Get Many, Update, Delete, Submit, Cancel                          |
| Loan Repayment          | `Loan Repayment`          | Create, Get, Get Many, Update, Delete, Submit, Cancel                          |
| Loan Write Off          | `Loan Write Off`          | Create, Get, Get Many, Update, Delete, Submit, Cancel                          |
| Loan Security           | `Loan Security`           | Create, Get, Get Many, Update, Delete                                          |
| Loan Repayment Schedule | `Loan Repayment Schedule` | Get, Get Many, **Simulate** — sin escritura                                    |
| Loan Interest Accrual   | `Loan Interest Accrual`   | Get, Get Many — solo lectura                                                   |
| Loan Demand             | `Loan Demand`             | Get, Get Many — solo lectura                                                   |

Todas las operaciones pasan por la API REST estándar de Frappe en `/api/resource/{doctype}`, con `GET`, `POST`, `PUT` y `DELETE`. Submit, Cancel, Approve y Reject llaman además a `/api/method/frappe.client.submit` o `/api/method/frappe.client.cancel`. Simulate, Get Due Details, Apply Charge y Request Closure llaman a los métodos propios de la app `lending` — ver más abajo.

Los nombres de doctype se verificaron contra [github.com/frappe/lending](https://github.com/frappe/lending), directorio `lending/loan_management/doctype/`.

> **`Loan Type` ahora se llama `Loan Product`.**
> El doctype se renombró cuando el módulo de préstamos se separó de ERPNext para convertirse en una aplicación propia. Los tutoriales y la documentación de ERPNext v13 siguen diciendo `Loan Type`, y `/api/resource/Loan Type` devuelve 404 en un sitio actual. Dos doctypes de garantía se renombraron a la vez: `Loan Security Pledge` → `Loan Security Assignment` y `Loan Security Unpledge` → `Loan Security Release`.

> **Loan Repayment Schedule, Loan Interest Accrual y Loan Demand son de solo lectura, a propósito.**
> Los tres los **genera** la aplicación: el cuadro de amortización al **desembolsar** un préstamo (y se regenera en cada reestructuración, tramo o pago anticipado), los devengos por el job programado detrás de `Process Loan Interest Accrual`, y las cuotas exigidas por `Process Loan Demand`. Cada importe que llevan se recalcula a partir del préstamo, su cuadro y su historial de devengos, y cada uno genera su propio asiento contable. Escribir uno vía REST sería sobrescrito por la siguiente ejecución programada, o dejaría el libro mayor del préstamo en desacuerdo con sus propias tablas hijas.

### Los endpoints de negocio de la aplicación

Más allá de los resources REST, la app `lending` expone algunos métodos propios en la whitelist. Cuatro se ofrecen como operaciones, porque hacen lo que `/api/resource` no sabe expresar:

| Operación                                   | Método de Frappe                                                  | Qué hace                                                                   |
| ------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Loan Repayment Schedule → **Simulate**      | `lending.api.get_repayment_schedule`                              | Construye un cuadro en memoria y devuelve las cuotas — **no crea nada**    |
| Loan → **Get Due Details**                  | `lending.api.get_due_details`                                     | Lo adeudado a una fecha: principal, intereses, penalizaciones y comisiones |
| Loan → **Apply Charge**                     | `lending.api.apply_charge`                                        | Aplica una comisión y genera la `Loan Demand` correspondiente              |
| Loan → **Request Closure**                  | `lending.…doctype.loan.loan.request_loan_closure`                 | Cierra un préstamo saldado, o lo marca `Loan Closure Requested`            |

**Simulate** es la que hay que usar para cotizar: toma un producto, un importe, un tipo y un plazo, y devuelve un item de n8n por cuota — sin `Loan`, sin `Loan Application`, sin ningún documento. **Get Due Details** responde a la pregunta del recobro en una sola llamada, en lugar de recorrer las `Loan Demand` y sumarlas a mano.

Otros dos métodos, `make_loan_disbursement` y `make_repayment_entry`, no se usan deliberadamente. Solo prerrellenan un borrador a partir del préstamo, algo que `POST /api/resource` ya hace exponiendo más campos — y `make_loan_disbursement` asigna `disbursement_date` desde su argumento `posting_date` y viceversa, de modo que ambas fechas salen intercambiadas. Crear el documento directamente evita heredar eso.

### Doctypes enviables y `docstatus`

Todos los doctypes de este nodo salvo `Loan Product` y `Loan Security` son **enviables** en Frappe: llevan un `docstatus` de `0` (borrador), `1` (enviado) o `2` (cancelado).

Aquí importa más que en un nodo de CRM o de RR. HH., porque **un documento contable en borrador no hace nada**. `POST /api/resource/Loan Disbursement` inserta un registro; no mueve dinero, no genera ningún asiento en el libro mayor y no produce cuadro de amortización. Un `Loan Repayment` en borrador no salda ninguna cuota. Create es, por tanto, la mitad de la operación.

Por eso este nodo expone **Submit** y **Cancel** junto al CRUD:

- **Submit** vuelve a leer el documento, rechaza en voz alta si ya está enviado o cancelado, y luego llama a `frappe.client.submit`. Esa relectura no es opcional: `frappe.client.submit` recibe un documento entero, porque en el servidor hace `frappe.get_doc(doc)`, que construye un objeto a partir del diccionario recibido en lugar de cargar uno.
- **Cancel** comprueba que el documento esté enviado y luego llama a `frappe.client.cancel`. Cancelar revierte los asientos del documento, y Frappe se niega cuando un documento posterior depende de él — no puedes cancelar un desembolso mientras haya una amortización encima. Ese error se propaga tal cual.

Frappe también se niega a *editar* un documento enviado: **Update** sobre un registro en `docstatus: 1` falla para cualquier campo no marcado `allow_on_submit`. En un `Loan` son Freeze Account, Freeze Date, Manual NPA, Unmark NPA y los tres campos de límite de «Line of Credit»; en un `Loan Repayment`, solo Manual Remarks. Para el resto, cancela y enmienda en Frappe.

### Aprobar / rechazar una solicitud de préstamo

`Loan Application.status` es un campo `Select` (`Open`, `Approved`, `Rejected`) declarado con **permlevel 1** — escribirlo exige un rol con acceso de permlevel 1, típicamente `Loan Manager`.

El nodo hace, en orden:

1. un `GET` del documento, para leer su `docstatus` actual;
2. un rechazo explícito si ya está enviado o cancelado — Frappe congela esos estados, y la solución es Cancel + Amend, no un fallo silencioso;
3. el cambio de `status` a `Approved` o `Rejected`;
4. un `POST /api/method/frappe.client.submit` con el documento resultante, que guarda *y* envía en una sola llamada.

La opción **Submit** (activa por defecto) controla el paso 4. Una solicitud aprobada solo se convierte en `Loan` una vez enviada, así que desactivarla deja la originación a medias — hazlo solo si una etapa posterior de tu workflow se encarga del envío.

### Lo que este nodo no cubre

Huecos deliberados en 0.1.0, todos abordables desde la interfaz de Frappe o con el nodo HTTP Request:

- **Las garantías más allá del registro.** `Loan Security` (el bien pignorable) está expuesto; `Loan Security Type`, `Loan Security Price`, `Loan Security Assignment` y `Loan Security Release`, no. Pignorar una garantía sobre un préstamo sigue haciéndose en Frappe.
- **Las tablas hijas.** `Loan Application.proposed_pledges`, `documents` y `co_applicants`, así como las tablas de comisiones, no están expuestas. Frappe las valida contra varios doctypes más, y una fila parcialmente rellena se rechaza de formas difíciles de explicar desde un workflow.
- **Reestructuraciones, devoluciones y ajustes.** `Loan Restructure`, `Loan Refund`, `Loan Adjustment` y `Loan Balance Adjustment` son excepciones del ciclo de vida con sus propias cadenas de validación.
- **Los procesos por lotes.** `Process Loan Interest Accrual`, `Process Loan Demand` y `Process Loan Security Shortfall` son jobs programados. Dispararlos desde un workflow es posible, pero rara vez es lo que quieres — ya están en el planificador de Frappe.

### Opciones de Get Many

| Opción             | Se traduce en                     | Notas                                                        |
| ------------------ | --------------------------------- | ------------------------------------------------------------ |
| Return All         | paginación auto de `limit_start`  | Trae 100 registros por petición hasta la última página       |
| Limit              | `limit_page_length`               | Se usa cuando Return All está desactivado                    |
| Offset             | `limit_start`                     | Se ignora cuando Return All está activo                      |
| Fields             | `fields`                          | Separados por comas, o array JSON. Por defecto `["*"]`        |
| Filters (JSON)     | `filters`                         | Sintaxis de filtros de Frappe                                 |
| Or Filters (JSON)  | `or_filters`                      | Misma sintaxis, combinada con OR                              |
| Sort Field / Order | `order_by`                        | p. ej. `modified desc`                                        |

Frappe solo devuelve la columna `name` cuando no se especifica `fields`, así que el nodo usa `["*"]` por defecto para darte el documento completo.

Los filtros aceptan las dos formas de Frappe — un objeto para igualdad simple, o un array de tripletas para operadores:

```json
{ "status": "Disbursed" }
```

```json
[["docstatus", "=", 1], ["days_past_due", ">", 30]]
```

Ten en cuenta que Frappe **no** devuelve tablas hijas en una consulta de lista. Para leer las cuotas de un `Loan Repayment Schedule`, usa **Get** sobre un cuadro concreto en lugar de **Get Many** con una lista de `fields`.

### Fechas

Frappe almacena datetimes **naïve**, interpretados en la zona horaria del sitio (**Settings > System Settings > Time Zone**). El nodo convierte los valores que llevan zona horaria — lo que produce el selector de fecha de n8n, como `2026-08-15T09:00:00+02:00` o `...Z` — a la **zona horaria del workflow de n8n**, y deja pasar sin tocar los que ya no la llevan.

Los campos `Date` se envían como `YYYY-MM-DD` y los `Datetime` como `YYYY-MM-DD HH:mm:ss`. Mantén la misma zona horaria en tu workflow de n8n y en tu sitio Frappe, o una amortización registrada a las 09:00 aterrizará a otra hora — y en un préstamo una hora no es cosmética: la fecha valor es a partir de la que se calculan los intereses.

**Aquí un mismo nombre de campo no siempre es del mismo tipo.** `posting_date` es un `Date` en `Loan` y `Loan Application`, pero un `Datetime` en `Loan Repayment`, `Loan Demand`, `Loan Interest Accrual` y `Loan Repayment Schedule`. `value_date` es un `Datetime` en `Loan Repayment` y un `Date` en `Loan Write Off`. Por eso el nodo indexa su tratamiento de fechas por *resource*, no solo por nombre de campo — ver `DATE_FIELD_KINDS` en `nodes/FrappeLending/types.ts`.

**`posting_date` no es escribible en `Loan Repayment` ni en `Loan Write Off`, y el nodo no lo ofrece.** Ambos doctypes lo marcan `reqd`, lo cual induce a error: su `validate()` asigna `self.posting_date = get_datetime()` sin condición, así que cualquier valor enviado se sustituye por el instante del procesamiento. `value_date` es la fecha que cuenta — `loan_repayment.py` pasa `posting_date=self.value_date` a cada asiento que genera.

### Gestión de errores

Frappe reporta sus errores en un campo `_server_messages` que contiene JSON codificado *dentro* de JSON, a menudo con marcado HTML. El nodo lo desenvuelve y expone el mensaje real — obtienes `Sanctioned Amount limit crossed for Loan Product CREDIT-AUTO-60` en lugar de `Request failed with status code 417`. Si no lo encuentra, recurre al campo `exception` y luego al código HTTP.

Las respuestas `401` y `403` llevan una pista adicional que apunta al rol de Frappe en lugar de a la credencial, porque casi siempre es esa la causa.

## Uso

Cada ejemplo siguiente es un nodo que puedes pegar en un workflow de n8n. Sustituye el bloque `credentials` por el tuyo.

### Campos Link

Los campos que apuntan a otro registro de Frappe son selectores, ya no texto libre. Dos formas,
según lo que contenga el doctype de destino:

- **Una lista con búsqueda** para todo lo que crece con la actividad diaria — préstamos, cuentas,
  desembolsos. El filtrado ocurre en Frappe, de 50 en 50, y la lista muestra una etiqueta legible
  junto al identificador: `ACC-LOAN-2026-00001 — Acme Corp`. Todos conservan una pestaña **By Name**
  para un valor literal o una expresión.
- **Una lista desplegable** para los doctypes de configuración que mantiene una administración —
  productos de préstamo, centros de coste, formas de pago. n8n los etiqueta como `… Name or ID`.

Un selector nunca bloquea: si la lista no puede leerse, el modo manual sigue aceptando el
identificador. Un campo con búsqueda se guarda como `{ "__rl": true, "mode": …, "value": … }`, de
ahí que los ejemplos lo escriban completo.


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

`product_code` se convierte en el identificador del documento (`autoname: field:product_code`), así que es lo que cualquier nodo posterior pasa como **Loan Product**. Los campos de cuenta son Links a registros `Account` de ERPNext: da el `name` de la cuenta, con la abreviatura de la empresa incluida.

Solo se exponen las cuentas que un workflow ajusta realmente. El doctype lleva una veintena más — cuentas de suspenso, de devengo, de condonación y de intereses adicionales, además de las cuatro secuencias de imputación. Eso es cableado del plan contable: configúralo una vez en la interfaz de Frappe.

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

El registro se crea como borrador con estado `Open`. `rate_of_interest`, `total_payable_amount` y `maximum_loan_amount` no se exponen: el doctype los marca como read-only y Frappe los calcula a partir del producto.

Frappe hace obligatorios `applicant_email_address` y `applicant_phone_number` cuando `applicant_type` vale `Customer`.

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

**Reject** es el mismo nodo con `"operation": "reject"`; pone el estado en `Rejected` y envía igual — una solicitud rechazada es un documento enviado, no un documento borrado.

La salida es el documento enviado completo, `docstatus` incluido, para que un nodo posterior pueda ramificar sobre él.

### Loan — create y luego submit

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

Es el envío lo que genera el `Loan Repayment Schedule`, así que lo habitual es encadenar un segundo nodo justo después:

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

`rate_of_interest` es opcional: Frappe lo toma del producto. Ponerlo aquí es como se registra un tipo negociado en un préstamo concreto. `is_term_loan` y `repayment_schedule_type` *no* se exponen — que un préstamo amortice es una propiedad de su `Loan Product`, no del préstamo.

Activa `auto_create_disbursement_on_loan_booking` en los campos adicionales si quieres que Frappe cree y envíe el desembolso por sí mismo al enviar el préstamo. Déjalo desactivado cuando el préstamo se pague en tramos.

### Workflow de originación completo

Seis nodos, de principio a fin: crear el préstamo, enviarlo, desembolsar y registrar la primera cuota. Pégalo tal cual en un lienzo de n8n.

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

Dos cosas sostienen esta cadena:

- **Cada create va seguido de un submit.** Los pasos 2, 4 y 6 no son adorno: sin ellos el préstamo no tiene cuadro de amortización, el dinero no se mueve y la amortización no salda ninguna cuota exigida. Es con diferencia el error más frecuente al manejar Frappe Lending por REST.
- **El paso 5 recupera con `$('2. Submit Loan')`** en vez de `$json.name`, porque a esa altura `$json` contiene el *desembolso*, no el préstamo. `Loan Repayment.against_loan` espera el préstamo.

`repayment_start_date` se fija un mes después del desembolso, y el `value_date` de la amortización coincide con la primera cuota. Lee el importe real de la cuota del `Loan Repayment Schedule` generado en lugar de fijar `337.42` a mano — o llama a **Loan Repayment Schedule → Simulate** antes de crear nada, para cotizar el préstamo primero.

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

`company`, `applicant` y `applicant_type` son `reqd` en el doctype pero también read-only con un `fetch_from` sobre el préstamo — Frappe los rellena, así que el nodo no los pide. Es `disbursement_date` lo que hace correr los intereses, no la fecha de creación del documento.

Acuérdate de **Submit**: un desembolso en borrador no mueve dinero.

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

Tú aportas `amount_paid`; Frappe decide cómo se reparte entre penalizaciones, intereses, comisiones y principal, siguiendo la secuencia de imputación configurada en el producto. Todos esos importes (`penalty_amount`, `interest_payable`, `principal_amount_paid`, `total_interest_paid`, la tabla `repayment_details`…) son read-only, así que el nodo no los expone.

`value_date` es obligatorio y no tiene valor por defecto en el doctype — es la fecha que usan el cálculo de intereses y todos los asientos generados. Dale la fecha en que el dinero llegó realmente, no la de la captura: `posting_date` lo sella el servidor con el momento del procesamiento y no se puede fijar. `repayment_type` vale `Normal Repayment` por defecto; los otros veinte valores cubren condonaciones, capitalizaciones y liquidaciones, y cada uno genera asientos completamente distintos para el mismo importe.

### Loan Demand — quién va con retraso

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

Este es el doctype que hay que leer para un workflow de reclamación, y no el préstamo en sí: `Loan.days_past_due` es un simple contador, mientras que las cuotas exigidas dicen *qué* está vencido — `demand_type` distingue `EMI` de `Penalty`, `Charges`, `BPI` y `Additional Interest`.

### Loan Repayment Schedule — obtener el cuadro activo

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

Filtrar por `status = Active` importa: cada reestructuración, tramo o pago anticipado marca el cuadro anterior como `Outdated` e inserta uno nuevo, de modo que un préstamo acumula varios a lo largo de su vida. Encadena un **Get** sobre el `name` resultante para leer las cuotas — Frappe no devuelve la tabla hija `repayment_schedule` en una consulta de lista.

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

`haircut` y `loan_to_value_ratio` llevan un `fetch_from` sobre el tipo de garantía pero no son read-only: déjalos vacíos para heredar los valores del tipo, o rellénalos para sobrescribirlos en este bien concreto. Vincular la garantía a un préstamo pasa por otro doctype — `Loan Security Assignment` — que este nodo no expone.

### Cancel

Cualquier resource enviable, dado su identificador de documento:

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

Cancelar revierte los asientos contables del documento. Frappe se niega cuando un documento posterior lo referencia — cancela la amortización antes que el desembolso que salda.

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

El nodo devuelve `{ "success": true, "doctype": "Loan Product", "name": "CREDIT-AUTO-60" }`. Frappe se niega a borrar un documento enviado, y cualquier documento al que otro registro esté enlazado — cancélalo primero.

## Compatibilidad

Probado de extremo a extremo con **n8n 2.x** y **Frappe Framework 16**, con **Frappe Lending 16** y ERPNext 16, sobre un sitio real.

El nodo apunta a `version-16`. También funciona en `version-15` — los endpoints REST, las transiciones de `docstatus` y todos los recursos CRUD se comportan igual — pero cuatro puntos difieren, y son los comportamientos de version-16 los que el nodo asume ahora:

| | `version-15` | `version-16` |
| --- | --- | --- |
| `Loan Demand` | ausente — el recurso responde *DocType Loan Demand not found* | presente |
| `lending.api` (Simulate, Get Due Details, Apply Charge) | ausente | presente |
| `Loan Application.status` | `allow_on_submit` — una solicitud enviada aún podía aprobarse | congelado al enviar — **aprueba o rechaza el borrador** |
| `value_date` en `Loan Repayment` / `Loan Write Off` | ausente, `posting_date` llevaba la fecha contable | obligatorio, y es el que fecha los asientos |

Además, el desk pasó de `/app/…` a `/desk/…` en Frappe 16 — el espacio de trabajo de préstamos está en `/desk/loans`. Esto solo afecta a los enlaces que abres en un navegador, no a las rutas REST que llama el nodo.

ERPNext es obligatorio: Frappe Lending está construido sobre él, y cada asiento que genera la aplicación aterriza en el plan contable de ERPNext. `Customer`, `Company`, `Account`, `Cost Center`, `Mode of Payment` y `Bank Account` — a todos los cuales enlaza este nodo — vienen de ERPNext, no de la aplicación `lending`.

Un sitio con ERPNext v13, antes de extraer el módulo de préstamos, **no** funciona: los doctypes se llamaban de otra forma entonces (`Loan Type` en lugar de `Loan Product`) y varios campos que este nodo escribe no existían.

En version-16 un `Loan Product` no puede crearse sin sus **secuencias de imputación** — el orden en que un cobro se aplica a penalización, interés, principal y cargos. No llevan indicador `reqd`, así que nada en el esquema las anuncia, pero la aplicación las valida en Python y rechaza la inserción con *Collection Offset Sequence For Standard Asset is mandatory*. Crea primero un `Loan Demand Offset Order` y pásalo a los cuatro campos **Collection Offset Sequence** (o define un valor por defecto en la `Company`).

## Recursos

- [Documentación de nodos comunitarios de n8n](https://docs.n8n.io/integrations/#community-nodes)
- [Documentación de la API REST de Frappe](https://docs.frappe.io/framework/user/en/api/rest)
- [Código fuente de Frappe Lending](https://github.com/frappe/lending)
- [Arquitectura de la credencial compartida](docs/CREDENTIALS.md)

## Historial de versiones

### 0.1.0

Versión inicial. Nodo Frappe Lending con los resources Loan Product, Loan Application, Loan, Loan Disbursement, Loan Repayment, Loan Write Off, Loan Security, Loan Repayment Schedule, Loan Interest Accrual y Loan Demand, las transiciones de `docstatus` Submit/Cancel, el workflow de aprobación Approve/Reject de solicitudes, y la credencial compartida `frappeApi`.

## Desarrollo

```bash
npm install
npm run build     # compila a dist/ y copia los iconos
npm run dev       # bucle de desarrollo contra un n8n local
npm run lint      # el mismo comando que ejecuta la CI
npm run lint:fix
```

No hay ningún runner de tests en este repositorio. Verifica los cambios con `npm run build` seguido de una carga real en n8n.

Consulta [AGENTS.md](AGENTS.md) para la guía completa del contribuidor.
