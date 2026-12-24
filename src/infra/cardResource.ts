import { envConfig } from "@/config/env";

import { createCardResourceFetcher } from "./pfetch";

export const fetchCardResource = createCardResourceFetcher(
  envConfig.resourceMirrors,
);
