import { apiFetch } from "./client";
import type { Engine } from "./types";

export const engines = {
  async list(): Promise<Engine[]> {
    const { engines: listed } = await apiFetch<{ engines: Engine[] }>("/v1/engines");
    return listed;
  },
};
