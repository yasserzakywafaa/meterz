export interface Resource {
  _id: string;
  name: string;
  type: "material" | "labor" | "plant";
  unit: string;
  defaultPriceUrl?: string;
  defaultRate?: number;
  createdAt: string;
  updatedAt: string;
}
