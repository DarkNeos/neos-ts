import type { CardMeta } from "@/api";

export interface SummonEntrance {
  theme: "seal" | "beam";
  name: string;
  atk: number;
  def: number;
}

export function summonEntrance({
  id,
  text,
  data,
}: CardMeta): SummonEntrance | undefined {
  const theme = id === 46986414 ? "seal" : id === 89631139 ? "beam" : undefined;
  const { atk, def } = data;
  if (
    !theme ||
    !text.name ||
    typeof atk !== "number" ||
    typeof def !== "number"
  )
    return undefined;
  return { theme, name: text.name, atk, def };
}
