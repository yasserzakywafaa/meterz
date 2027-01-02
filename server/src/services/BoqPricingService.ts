import { BoqItem } from "../models/types/boq";
import { Project } from "../models/types/project";
import { isAllowance } from "./boq/allowanceLine";
import { countryFrom, priceBoq } from "./boq/marketRates";
import { Resource } from "../models/types/resource";
import { getPricesForResources } from "./PriceFetchService";
import ProjectServices from "./projectService";
import KnowledgeSuggestionService from "./KnowledgeSuggestionService";

const DEFAULT_CONTINGENCY: Record<string, number> = {
  low: 5,
  medium: 10,
  high: 15,
};

function getContingencyPercent(project: Project): number {
  const s = project.settings;
  if (s?.contingencyPercent != null && Number.isFinite(s.contingencyPercent)) {
    return s.contingencyPercent;
  }
  const profile = s?.riskProfile;
  return profile && DEFAULT_CONTINGENCY[profile] != null
    ? DEFAULT_CONTINGENCY[profile]
    : 10;
}

const withoutMarket = ({ market: _market, ...item }: BoqItem): BoqItem => item;

function findResourceForItem(
  item: BoqItem,
  resources: Resource[],
): Resource | undefined {
  if (item.resourceId) {
    return resources.find((r) => r._id === item.resourceId);
  }
  const desc = (item.description ?? "").toLowerCase();
  const unit = (item.unit ?? "").toLowerCase();
  return resources.find((r) => {
    const rName = (r.name ?? "").toLowerCase();
    const rUnit = (r.unit ?? "").toLowerCase();
    return (desc.includes(rName) || rName.includes(desc)) && rUnit === unit;
  });
}

/**
 * A saved BOQ with market prices, unless it was priced with them before or its project names no country
 * they are kept for and the reader chose none. Nothing is stored: the next save keeps what the reader sees.
 */
export const withProjectPrices = async <P extends Pick<Project, "boq" | "settings"> | null>(project: P, chosen?: string): Promise<P> => {
  const code = countryFrom(project?.settings?.location?.country) ?? countryFrom(chosen);
  if (!project?.boq?.items?.length || project.boq.prices || !code) return project;
  const { items, prices } = await priceBoq(project.boq.items, code, project.boq.currency ?? project.settings?.location?.currency);
  return prices ? { ...project, boq: { ...project.boq, items, prices, currency: prices.currency } } : project;
};

/**
 * Run rate buildup and persist updated BOQ. Fetches live prices when resources have URLs.
 * Falls back to Knowledge Base historical prices when no URL or default rate is available.
 * Lines no resource fits get today's market price where there is one.
 */
export async function runBoqPricing(projectId: string): Promise<Project | null> {
  const project = (await ProjectServices.getProjectById(projectId)) as Project | null;
  if (!project?.boq?.items?.length) {
    return project;
  }

  const resources: Resource[] = project.resources ?? [];
  const contingencyPercent = getContingencyPercent(project);
  const factor = 1 + contingencyPercent / 100;
  const workspaceId = project.workspaceId;

  const priceMap = await getPricesForResources(resources);

  const items: BoqItem[] = await Promise.all(
    project.boq.items.map(async (item) => {
      // not a counted quantity: it has a price only when someone types one
      if (isAllowance(item)) return item;
      const resource = findResourceForItem(item, resources);
      if (!resource) {
        return item;
      }
      let unitPrice = priceMap.get(resource._id) ?? resource.defaultRate;

      // KB fallback: query knowledge base for historical price when no other source found
      if ((unitPrice == null || !Number.isFinite(unitPrice)) && workspaceId) {
        try {
          const kbPrice = await KnowledgeSuggestionService.getKBPriceForResource(
            workspaceId,
            resource.name,
            resource.unit,
          );
          if (kbPrice?.averagePrice != null) {
            unitPrice = kbPrice.averagePrice;
          }
        } catch {
          // KB is optional; don't block pricing if it fails
        }
      }

      if (unitPrice == null || !Number.isFinite(unitPrice)) {
        return item;
      }
      const rate = Math.round(unitPrice * factor * 100) / 100;
      const quantity = item.quantity ?? 0;
      const amount =
        Number.isFinite(quantity) && Number.isFinite(rate)
          ? Math.round(quantity * rate * 100) / 100
          : undefined;
      return {
        ...withoutMarket(item),
        rate,
        amount,
      };
    }),
  );

  const code = project.boq.prices?.country ?? countryFrom(project.settings?.location?.country);
  const market = code ? await priceBoq(items, code, project.settings?.location?.currency ?? project.boq.currency) : null;

  const updated = await ProjectServices.updateProjectBoq(projectId, {
    boq: {
      ...project.boq,
      items: market?.items ?? items,
      ...(market?.prices ? { prices: market.prices, currency: market.prices.currency } : {}),
      processedAt: project.boq.processedAt ?? new Date().toISOString(),
      sourceFiles: project.boq.sourceFiles,
    },
    tenderInfo: project.tenderInfo,
  });

  return updated;
}
