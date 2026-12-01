import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { OrderSearchSchema, OrderCreateSchema, OrderUpdateSchema } from "../schemas/index.js";
import {
  buildJsonApiBody,
  registerSearchTool,
  registerGetTool,
  registerCreateTool,
  registerUpdateTool,
  registerDeleteTool,
} from "./crud-factory.js";
import { defaultDeleteDescription } from "./description-builders.js";
import { registerTabTools } from "./tab-tools.js";
import type { TabDefinition } from "./tab-tools.js";

const OPTS = {
  entityName: "bon de commande",
  entityNamePlural: "bons de commande",
  apiPath: "/orders",
  prefix: "boond_orders",
};

// `ENTITY_TABS.orders` — verified live on 2026-09-26 (issue #258).
const ORDER_TABS: TabDefinition[] = [
  {
    name: "information",
    tab: "information",
    title: "Informations complètes d'un bon de commande",
    subject: "les informations complètes",
    content: "période, conditions de paiement, références acheteur, prestations et projet liés",
    returns: "Fiche complète du bon de commande (relations société, contact, projet, prestations incluses).",
  },
  {
    name: "actions",
    tab: "actions",
    title: "Actions liées à un bon de commande",
    subject: "les actions",
    content: "envois, relances, notes",
    returns: "Liste des actions rattachées au bon de commande.",
  },
  {
    name: "invoices",
    tab: "invoices",
    title: "Factures d'un bon de commande",
    subject: "les factures émises",
    content: "référence, période, état, montants HT/TTC",
    returns:
      "Liste des factures rattachées au bon de commande, précédée des totaux calculés par BoondManager : commandé HT, facturé HT/TTC, reste à facturer (`deltaInvoicedExcludingTax`) et répartition par état.",
    behaviour: [
      "C'est l'entrée de la préparation de facturation : `deltaInvoicedExcludingTax` > 0 signifie qu'il reste à facturer sur la commande.",
    ],
  },
];

/** Maps convenience inputs and schedule shortcuts to the Boond JSON:API body. */
function buildOrderBody(params: Record<string, unknown>): unknown {
  const { id, companyId, projectId, billingDetailId, deliveryIds, ...rest } = params;
  return buildJsonApiBody("order", orderAttributes(rest), id as string | undefined, {
    company: companyId ? { id: String(companyId), type: "company" } : undefined,
    project: projectId ? { id: String(projectId), type: "project" } : undefined,
    billingDetail: billingDetailId ? { id: String(billingDetailId), type: "billingdetail" } : undefined,
    deliveriesPurchases: Array.isArray(deliveryIds)
      ? deliveryIds.map((deliveryId) => ({ id: String(deliveryId), type: "delivery" }))
      : undefined,
  });
}

function normalizeSchedules(schedules?: Array<Record<string, unknown>>): Array<Record<string, unknown>> | undefined {
  return schedules?.map((schedule) => {
    const amount =
      typeof schedule.amountExcludingTax === "number"
        ? schedule.amountExcludingTax
        : typeof schedule.turnoverTermOfPaymentExcludingTax === "number"
          ? schedule.turnoverTermOfPaymentExcludingTax
          : undefined;
    return {
      ...(typeof schedule.id === "string" ? { id: schedule.id } : {}),
      date: schedule.date ?? schedule.endDate ?? schedule.startDate,
      title: schedule.title ?? "Echeance",
      turnoverQuotaExcludingTax: schedule.turnoverQuotaExcludingTax ?? amount ?? 0,
      turnoverTermOfPaymentExcludingTax: schedule.turnoverTermOfPaymentExcludingTax ?? amount ?? 0,
      forceTermOfPaymentExcludingTax: schedule.forceTermOfPaymentExcludingTax ?? true,
    };
  });
}

function orderAttributes(params: Record<string, unknown>): Record<string, unknown> {
  const { reference, orderDate, amountExcludingTax, schedules, note, ...attrs } = params;
  return {
    ...attrs,
    ...(reference ? { number: reference } : {}),
    ...(orderDate ? { date: orderDate } : {}),
    ...(amountExcludingTax !== undefined ? { turnoverOrderedExcludingTax: amountExcludingTax } : {}),
    ...(Array.isArray(schedules) ? { schedules: normalizeSchedules(schedules as Array<Record<string, unknown>>) } : {}),
    ...(note ? { informationComments: note } : {}),
  };
}

export function registerOrderTools(server: McpServer): void {
  registerSearchTool(server, OPTS, {
    schema: OrderSearchSchema,
    description: `Recherche des bons de commande dans BoondManager avec filtres par société et projet.

\`companyId\` / \`projectId\` sont convertis en références \`keywords\` (CSOC<id> / PRJ<id>) : l'API n'a pas de paramètre dédié.

Returns: Liste des bons de commande correspondants.`,
  });
  registerGetTool(server, OPTS, { withTab: false });
  registerCreateTool(server, OPTS, OrderCreateSchema, buildOrderBody, {
    description: `Crée un bon de commande client dans BoondManager (obligatoire pour facturer depuis BoondManager).

Quand : après avoir vérifié qu'aucune commande n'existe déjà (\`boond_projects_orders\`, \`boond_orders_search\` par société) ; pour le parcours complet (BDC client ou non, délai de paiement, écart de jours), suivre \`boond_workflow_creer_commande\`.
Plutôt que : \`boond_orders_update\` si la commande existe déjà.

- Écriture non idempotente : deux appels créent deux commandes.
- La société est celle qu'on **facture**, pas le client final (qui va dans \`note\`).
- \`customerAgreement: true\` systématiquement ; \`paymentTerm\` vaut 30 j net si omis : le demander.
- Observé en réel le 01/12/2026 : référence, dates, montant, accord client et commentaire enregistrés. \`paymentTerm\`, \`billingDetailId\` et \`deliveryIds\` sont dérivés du modèle lu en API, pas encore éprouvés en écriture : relire avec \`boond_orders_information\`.

Returns : confirmation, ID créé (\`structuredContent.id\`) et fiche du bon de commande.`,
  });
  // Updates go through PUT /orders/{id}/information — the base resource
  // returns 405 on PATCH (issue #134, same root cause as #124).
  registerUpdateTool(server, OPTS, OrderUpdateSchema, buildOrderBody, {
    method: "PUT",
    pathSuffix: "information",
  });
  registerDeleteTool(server, OPTS, {
    title: "Supprimer un bon de commande",
    description: defaultDeleteDescription({
      entityName: "bon de commande",
      entityNamePlural: "bons de commande",
      prefix: "boond_orders",
    }),
  });

  registerTabTools(server, OPTS, ORDER_TABS);
}
