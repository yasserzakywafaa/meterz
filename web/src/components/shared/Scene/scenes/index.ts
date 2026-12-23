import { SceneDef } from "../draw";
import { compare } from "./compare";
import { files } from "./files";
import { levels } from "./levels";
import { mark } from "./mark";
import { missing } from "./missing";
import { register } from "./register";
import { sight } from "./sight";
import { takeoff } from "./takeoff";
import { workflow } from "./workflow";

export const SCENES = {
  takeoff,
  files,
  workflow,
  compare,
  levels,
  register,
  sight,
  mark,
  missing,
} satisfies Record<string, SceneDef>;

export type SceneName = keyof typeof SCENES;
