export interface Resource {
  _id: string;
  name: string;
  type: "material" | "labor" | "plant";
  unit: string;
  defaultPriceUrl?: string;
  defaultRate?: number;
  sourceWorkspaceId?: string;
  createdAt: string;
  updatedAt: string;
}
