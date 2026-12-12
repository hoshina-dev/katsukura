import { ActionIcon, Anchor, Button, FileButton, Group, Stack, Text } from "@mantine/core";
import { IconFileTypePdf, IconUpload, IconX } from "@tabler/icons-react";
import { useRef, useState } from "react";

import { type SubmitResult, uploadSpecificationPdf } from "@/app/actions";
import { MAX_SPECIFICATION_PDFS } from "@/libs/inventory";
import { useRouter } from "@/libs/nav";

import { Section } from "./Section";

// The stored key ends in <name>_<ms>_<rand>.pdf; show the original name
function fileLabel(url: string) {
  const file = decodeURIComponent(url.split("/").pop() ?? "");
  return file.replace(/_\d+_[0-9a-f]{8}\.pdf$/, ".pdf") || "Specification.pdf";
}

function asList(value: string[] | null | undefined) {
  return value ?? [];
}

interface SpecificationPdfFieldProps {
  value: string[] | null;
  // Called with the next list, or null when empty; returns a save error
  onChange: (urls: string[] | null) => Promise<string | undefined> | void;
}

export function SpecificationPdfField({
  value,
  onChange,
}: SpecificationPdfFieldProps) {
  const urls = asList(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Clears the file input, so picking the same file again fires onChange
  const resetFile = useRef<() => void>(null);
  const remaining = MAX_SPECIFICATION_PDFS - urls.length;
  const full = remaining <= 0;

  const commit = async (next: string[]) =>
    (await onChange(next.length > 0 ? next : null)) ?? undefined;

  const run = async (task: () => Promise<string | undefined>) => {
    setBusy(true);
    setError((await task()) ?? null);
    setBusy(false);
  };

  const upload = (files: File[]) => {
    resetFile.current?.();
    if (files.length === 0) return;
    if (full) {
      setError(`A unit can have at most ${MAX_SPECIFICATION_PDFS} PDFs`);
      return;
    }
    const accepted = files.slice(0, remaining);
    const skipped = files.length - accepted.length;
    run(async () => {
      const next = [...urls];
      const problems: string[] = [];
      for (const file of accepted) {
        const form = new FormData();
        form.set("file", file);
        const result = await uploadSpecificationPdf(form);
        if (!result.url) {
          problems.push(result.error ?? `${file.name} could not be uploaded`);
          continue;
        }
        next.push(result.url);
      }
      if (next.length !== urls.length) {
        const saveError = await commit(next);
        if (saveError) problems.push(saveError);
      }
      if (skipped > 0) {
        problems.push(
          `Only ${remaining} more PDF${remaining === 1 ? "" : "s"} can be added (at most ${MAX_SPECIFICATION_PDFS})`,
        );
      }
      return problems[0];
    });
  };

  return (
    <Stack gap="xs">
      {urls.length > 0 ? (
        <Stack gap={6}>
          {urls.map((url) => (
            <Group key={url} gap="xs" wrap="nowrap">
              <IconFileTypePdf size={20} stroke={1.5} style={{ flexShrink: 0 }} />
              <Anchor
                href={url}
                target="_blank"
                rel="noreferrer"
                size="sm"
                truncate
                style={{ flex: 1, minWidth: 0 }}
              >
                {fileLabel(url)}
              </Anchor>
              <ActionIcon
                variant="subtle"
                color="red"
                size="sm"
                disabled={busy}
                aria-label={`Unlink ${fileLabel(url)}`}
                onClick={() =>
                  run(async () =>
                    commit(urls.filter((other) => other !== url)),
                  )
                }
              >
                <IconX size={14} />
              </ActionIcon>
            </Group>
          ))}
        </Stack>
      ) : (
        <Text size="sm" c="dimmed">
          No specification attached
        </Text>
      )}
      <Group gap="xs">
        <FileButton
          onChange={upload}
          accept="application/pdf"
          multiple
          disabled={full || busy}
          resetRef={resetFile}
        >
          {(props) => (
            <Button
              {...props}
              variant="default"
              size="xs"
              loading={busy}
              disabled={full || busy}
              leftSection={<IconUpload size={14} />}
            >
              {urls.length > 0 ? "Add PDF" : "Upload PDF"}
            </Button>
          )}
        </FileButton>
        <Text size="xs" c="dimmed">
          PDF, at most 10 MB each. At most {MAX_SPECIFICATION_PDFS} PDFs per
          unit
          {full ? " (full)" : ""}.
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
  value: string[] | null;
  save: (urls: string[] | null) => Promise<SubmitResult>;
}) {
  const router = useRouter();
  return (
    <Section title="Specification">
      <SpecificationPdfField
        value={value}
        onChange={async (urls) => {
          const result = await save(urls);
          if (result.error) return result.error;
          router.refresh();
        }}
      />
    </Section>
  );
}
