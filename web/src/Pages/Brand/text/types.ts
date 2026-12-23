import type { ElementKey, LogoFileKey, RoleKey, StatusKey, TypeKey } from "../brand";
import type { SceneName } from "src/components/shared/Scene";

type Item = [title: string, body: string];

export interface BrandText {
  title: string;
  dek: string;
  version: string;
  logoPack: string;
  asText: string;
  do: string;
  dont: string;
  rules: { title: string; items: Item[] };
  about: { title: string; body: string; promises: Item[] };
  naming: { title: string; head: [string, string, string]; rows: [string, string, string][] };
  voice: { title: string; items: Item[]; formats: string; formatRows: { spelling: string; number: string; date: string; address: string }; spelling: [string, string, string, string]; address: [string, string, string, string] };
  logo: {
    title: string;
    meaning: string;
    facts: Item[];
    clearSpace: string;
    files: string;
    file: Record<LogoFileKey, string>;
    donts: string[];
  };
  color: {
    title: string;
    body: string;
    role: string;
    use: string;
    light: string;
    dark: string;
    roles: Record<RoleKey, Item>;
    elementsTitle: string;
    elementsBody: string;
    elements: Record<ElementKey, Item>;
    statusTitle: string;
    statusBody: string;
    status: Record<StatusKey, Item>;
    contrastTitle: string;
    contrastBody: string;
    on: string;
    white: string;
  };
  type: { title: string; body: string; fonts: Item[]; head: [string, string, string, string]; scale: Record<TypeKey, [name: string, sample: string]>; donts: string[] };
  layout: { title: string; items: Item[] };
  motion: { title: string; body: string; scenes: Record<SceneName, Item>; rules: string[] };
  use: { title: string; items: string[]; contact: string; contactLink: string };
}
