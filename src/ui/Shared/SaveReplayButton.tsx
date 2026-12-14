import { DownloadOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { replayStore } from "@/stores";
import { Button, type ButtonProps } from "@/ui/controls";

export const SaveReplayButton = ({
  previous = false,
  alwaysVisible = false,
  size,
  type,
}: {
  previous?: boolean;
  alwaysVisible?: boolean;
  size?: ButtonProps["size"];
  type?: ButtonProps["type"];
}) => {
  const { t } = useTranslation("ReplayModal");
  const { recordedCount, lastReplay, isReplay } = useSnapshot(replayStore);
  const canSave = (recordedCount > 0 && !isReplay) || Boolean(lastReplay);
  if (!canSave && !alwaysVisible) return null;
  const label = previous ? t("SavePrevious") : t("SaveReplay");
  return (
    <Button
      aria-label={label}
      data-testid="save-replay"
      icon={<DownloadOutlined />}
      size={size}
      type={type}
      disabled={!canSave}
      onClick={() => replayStore.download()}
    >
      {label}
    </Button>
  );
};
