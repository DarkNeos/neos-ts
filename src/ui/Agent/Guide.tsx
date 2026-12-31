import { PageVisit } from "@/ui/Shared/PageVisit";

import prompt from "./guide.md?raw";
import styles from "./Guide.module.scss";

export function Component() {
  return (
    <main lang="en" className={styles.guide}>
      <PageVisit section="for-agent" />
      {prompt.trim()}
    </main>
  );
}
