import type { LobbyTheme } from "../LobbyTheme";
import styles from "./index.module.scss";

function Crest() {
  return (
    <>
      <span className={styles.lantern} />
      <span className={styles.ram} />
      <span className={styles.lantern} />
    </>
  );
}

export default {
  backdrop: () => <span className={styles.scenery} />,
  home: () => (
    <span className={styles.home}>
      <span className={styles.banner}>
        <Crest />
      </span>
    </span>
  ),
  match: () => (
    <span className={styles.match}>
      <Crest />
    </span>
  ),
  build: () => (
    <span className={styles.build}>
      <Crest />
    </span>
  ),
} satisfies LobbyTheme;
