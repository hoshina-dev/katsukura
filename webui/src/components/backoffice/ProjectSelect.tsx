import { Select, type SelectProps } from "@mantine/core";
import { IconFolder } from "@tabler/icons-react";
import { useEffect, useState } from "react";

import type { SubmitResult } from "@/app/actions";
import { GENERAL_PROJECT, type Project } from "@/libs/inventory";
import { listProjects } from "@/libs/katsukuraApi";
import { useRouter } from "@/libs/nav";

type ProjectSelectProps = Omit<SelectProps, "data" | "value" | "onChange"> & {
  // null is General
  value: string | null;
  onChange: (projectId: string | null) => void;
};

// Clearing the choice puts the unit or item in General
export function ProjectSelect({ value, onChange, ...props }: ProjectSelectProps) {
  const [projects, setProjects] = useState<Project[] | null>(null);

  useEffect(() => {
    let current = true;
    listProjects()
      .then(({ data }) => current && setProjects(data))
      .catch(() => current && setProjects([]));
    return () => {
      current = false;
    };
  }, []);

  return (
    <Select
      label="Project"
      placeholder={projects === null ? "Loading…" : "General"}
      data={(projects ?? []).map((project) => ({
        value: project.id,
        label: project.name,
      }))}
      value={value}
      onChange={onChange}
      clearable
      searchable
      nothingFoundMessage="No matching projects"
      {...props}
    />
  );
}

// Saves on change, then refreshes the page
export function ProjectAssignment({
  value,
  save,
}: {
  value: string | null;
  save: (projectId: string | null) => Promise<SubmitResult>;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <ProjectSelect
      label={null}
      aria-label="Project"
      w={220}
      leftSection={<IconFolder size={16} />}
      value={value}
      disabled={pending}
      error={error}
      onChange={async (projectId) => {
        setPending(true);
        const result = await save(projectId);
        setPending(false);
        setError(result.error ?? null);
        if (!result.error) router.refresh();
      }}
    />
  );
}

// Project names by id, plus GENERAL_PROJECT: "General"
export function useProjectNames(token: number) {
  const [names, setNames] = useState<Record<string, string>>({
    [GENERAL_PROJECT]: "General",
  });
  useEffect(() => {
    let current = true;
    listProjects()
      .then(({ data }) => {
        if (!current) return;
        setNames({
          [GENERAL_PROJECT]: "General",
          ...Object.fromEntries(data.map((project) => [project.id, project.name])),
        });
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [token]);
  return names;
}
