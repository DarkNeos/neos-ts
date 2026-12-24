import { useEnv } from "@/hook";

import NeosDevConfig from "../../neos.config.json";
import NeosProdConfig from "../../neos.config.prod.json";

const { DEV } = useEnv();

type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y
  ? 1
  : 2
  ? true
  : false;

type Expect<T extends true> = T;

// 镜像的域名是配置数据，开发与生产环境可以有不同的映射。
type ConfigShape<T extends { resourceMirrors: Record<string, string> }> = Omit<
  T,
  "resourceMirrors"
> & { resourceMirrors: Record<string, string> };

type _ = Expect<
  Equal<ConfigShape<typeof NeosDevConfig>, ConfigShape<typeof NeosProdConfig>>
>;

export const envConfig = DEV ? NeosDevConfig : NeosProdConfig;
