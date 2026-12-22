import { InboxOutlined } from "@ant-design/icons";
import React from "react";

import { FileDrop, UploadProps } from "@/ui/controls";

export const Uploader: React.FC<
  UploadProps & { text?: string; hint?: string }
> = ({ text, hint, ...uploadProps }) => (
  <div>
    <FileDrop {...uploadProps} style={{ width: "100%", margin: "20px 0 10px" }}>
      <p className="neos-upload-drag-icon">
        <InboxOutlined aria-hidden />
      </p>
      <p className="neos-upload-text">{text}</p>
      <p className="neos-upload-hint">{hint}</p>
    </FileDrop>
  </div>
);
