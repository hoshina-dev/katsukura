import { Anchor, Button, FileButton, Group, Stack, Text } from "@mantine/core";
import { IconFileTypePdf, IconUpload, IconX } from "@tabler/icons-react";
import { useRef, useState } from "react";

import { type SubmitResult, uploadSpecificationPdf } from "@/app/actions";
import { useRouter } from "@/libs/nav";

import { Section } from "./Section";

// The stored key ends in <name>_<ms>_<rand>.pdf; show the original name
function fileLabel(url: string) {
  const file = decodeURIComponent(url.split("/").pop() ?? "");
  return file.replace(/_\d+_[0-9a-f]{8}\.pdf$/, ".pdf") || "Specification.pdf";
}

interface SpecificationPdfFieldProps {
  value: string | null;
  // Called with the uploaded URL, or null to remove; returns a save error
  onChange: (url: string | null) => Promise<string | undefined> | void;
}

export function SpecificationPdfField({ value, onChange }: SpecificationPdfFieldProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Clears the file input, so picking the same file again fires onChange
  const resetFile = useRef<() => void>(null);

  const run = async (task: () => Promise<string | undefined>) => {
    setBusy(true);
    setError((await task()) ?? null);
    setBusy(false);
  };

  const upload = (file: File | null) => {
    resetFile.current?.();
    if (!file) return;
    run(async () => {
      const form = new FormData();
      form.set("file", file);
      const result = await uploadSpecificationPdf(form);
      if (!result.url) return result.error;
      return (await onChange(result.url)) ?? undefined;
    });
  };

  return (
    <Stack gap="xs">
      {value ? (
        <Group gap="xs" wrap="nowrap">
          <IconFileTypePdf size={20} stroke={1.5} style={{ flexShrink: 0 }} />
          <Anchor href={value} target="_blank" rel="noreferrer" size="sm" truncate>
            {fileLabel(value)}
          </Anchor>
        </Group>
      ) : (
        <Text size="sm" c="dimmed">
          No specification attached
        </Text>
      )}
      <Group gap="xs">
        <FileButton onChange={upload} accept="application/pdf" resetRef={resetFile}>
          {(props) => (
            <Button
              {...props}
              variant="default"
              size="xs"
              loading={busy}
              leftSection={<IconUpload size={14} />}
            >
              {value ? "Replace PDF" : "Upload PDF"}
            </Button>
          )}
        </FileButton>
        {value && (
          <Button
            variant="subtle"
            color="red"
            size="xs"
            disabled={busy}
            leftSection={<IconX size={14} />}
            onClick={() => run(async () => (await onChange(null)) ?? undefined)}
          >
            Remove
          </Button>
        )}
        <Text size="xs" c="dimmed">
          PDF, at most 10 MB
        </Text>
      </Group>
      {error && (
        <Text size="xs" c="red.8">
          {error}
        </Text>
      )}
    </Stack>
  );
}

// Unit page section: each change is saved straight away
export function SpecificationPdf({
  value,
  save,
}: {
  value: string | null;
  save: (url: string | null) => Promise<SubmitResult>;
}) {
  const router = useRouter();
  return (
    <Section title="Specification">
      <SpecificationPdfField
        value={value}
        onChange={async (url) => {
          const result = await save(url);
          if (result.error) return result.error;
          router.refresh();
        }}
      />
    </Section>
  );
}
