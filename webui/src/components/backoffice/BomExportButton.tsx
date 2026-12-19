"use client";

import { ActionIcon, Button, Tooltip } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
import { useState } from "react";

import { downloadBomExcel } from "@/libs/bomExcel";
import type { PartDetail } from "@/libs/inventory";
import { getPart } from "@/libs/katsukuraApi";

type BomExportButtonProps = {
  partId: string;
  /** Shown in tooltips when export fails */
  unitName: string;
  variant: "row" | "detail";
  disabled?: boolean;
  onError?: (message: string) => void;
};

export function BomExportButton({
  partId,
  unitName,
  variant,
  disabled,
  onError,
}: BomExportButtonProps) {
  const [loading, setLoading] = useState(false);

  const exportBom = async () => {
    setLoading(true);
    try {
      const part: PartDetail = await getPart(partId);
      if (part.components.length === 0) {
        onError?.(`${unitName} has no BOM components to export.`);
        return;
      }
      await downloadBomExcel(part);
    } catch (error) {
      onError?.(
        error instanceof Error ? error.message : "Could not export this BOM.",
      );
    } finally {
      setLoading(false);
    }
  };

  if (variant === "detail") {
    return (
      <Button
        variant="default"
        leftSection={<IconDownload size={16} />}
        loading={loading}
        disabled={disabled || loading}
        onClick={() => void exportBom()}
      >
        Export Excel
      </Button>
    );
  }

  return (
    <Tooltip label="Export Excel">
      <ActionIcon
        variant="subtle"
        color="gray"
        aria-label={`Export ${unitName} BOM to Excel`}
        loading={loading}
        disabled={disabled || loading}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void exportBom();
        }}
      >
        <IconDownload size={16} stroke={1.5} />
      </ActionIcon>
    </Tooltip>
  );
}