import {
  ActionIcon,
  Alert,
  AspectRatio,
  Box,
  Button,
  Center,
  Group,
  Menu,
  Modal,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import {
  IconDots,
  IconFolders,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";

import { PageError } from "@/app/error";
import {
  GENERAL_PROJECT,
  type Project,
  type ProjectList,
  projectHref,
} from "@/libs/inventory";
import {
  ApiError,
  createProject,
  deleteProject,
  listProjects,
  updateProject,
} from "@/libs/katsukuraApi";
import { Link, useRefreshToken, useRouter } from "@/libs/nav";

import { ConfirmModal } from "./ConfirmModal";
import { ImageUploader } from "./ImageUploader";
import { PageHeader } from "./PageHeader";
import { PartImage } from "./PartImage";

const linkStyle = { textDecoration: "none", color: "inherit" };
const GRID_COLS = { base: 1, xs: 2, md: 3, lg: 4 };

function counts({ part_count, item_count }: Pick<Project, "part_count" | "item_count">) {
  return `${part_count} ${part_count === 1 ? "unit" : "units"} · ${item_count} ${item_count === 1 ? "item" : "items"}`;
}

function errorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Could not reach the inventory API. Try again.";
}

export function ProjectsPage() {
  const token = useRefreshToken();
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; list: ProjectList }
  >({ status: "loading" });
  // null: closed; undefined project: creating
  const [editing, setEditing] = useState<{ project?: Project } | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);

  useEffect(() => {
    let cancel = false;
    listProjects()
      .then((list) => !cancel && setState({ status: "ready", list }))
      .catch(
        (error: unknown) =>
          !cancel && setState({ status: "error", message: errorMessage(error) }),
      );
    return () => {
      cancel = true;
    };
  }, [token]);

  return (
    <Stack gap="md">
      <PageHeader
        title="Projects"
        actions={
          <Button
            leftSection={<IconPlus size={16} />}
            onClick={() => setEditing({})}
          >
            New project
          </Button>
        }
      />
      {state.status === "loading" && (
        <SimpleGrid cols={GRID_COLS} spacing="sm">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} height={260} />
          ))}
        </SimpleGrid>
      )}
      {state.status === "error" && <PageError message={state.message} />}
      {state.status === "ready" && (
        <SimpleGrid cols={GRID_COLS} spacing="sm">
          <GeneralCard counts={state.list.general} />
          {state.list.data.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onEdit={() => setEditing({ project })}
              onDelete={() => setDeleting(project)}
            />
          ))}
        </SimpleGrid>
      )}
      {editing && (
        <ProjectFormModal
          project={editing.project}
          onClose={() => setEditing(null)}
        />
      )}
      <DeleteProjectModal project={deleting} onClose={() => setDeleting(null)} />
    </Stack>
  );
}

function CardBody({
  title,
  description,
  footer,
}: {
  title: string;
  description: string | null;
  footer: string;
}) {
  return (
    <Stack gap={4} p="sm">
      <Text fw={500} truncate>
        {title}
      </Text>
      {description && (
        <Text size="sm" c="dimmed" lineClamp={2}>
          {description}
        </Text>
      )}
      <Text size="xs" c="dimmed" className="tabular">
        {footer}
      </Text>
    </Stack>
  );
}

// Parts and items without a project
function GeneralCard({
  counts: general,
}: {
  counts: ProjectList["general"];
}) {
  return (
    <Link href={projectHref(GENERAL_PROJECT)} className="catalog-card-link" style={linkStyle}>
      <Box className="panel catalog-card project-card-general" h="100%">
        <AspectRatio ratio={16 / 9}>
          <Center>
            <IconFolders size={40} stroke={1.5} />
          </Center>
        </AspectRatio>
        <CardBody
          title="General"
          description="Units and items not in any project"
          footer={counts(general)}
        />
      </Box>
    </Link>
  );
}

function ProjectCard({
  project,
  onEdit,
  onDelete,
}: {
  project: Project;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(project.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skipBlur = useRef(false);
  const savingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!renaming) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [renaming]);

  const startRename = () => {
    setName(project.name);
    setError(null);
    setRenaming(true);
  };

  const cancelRename = () => {
    skipBlur.current = true;
    setRenaming(false);
    setError(null);
  };

  const saveName = async () => {
    if (savingRef.current) return;
    const next = name.trim();
    if (!next) {
      setError("Name is required");
      return;
    }
    if (next === project.name) {
      setRenaming(false);
      setError(null);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await updateProject(project.id, { name: next });
    } catch (error) {
      setError(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
      return;
    }
    savingRef.current = false;
    setRenaming(false);
    setSaving(false);
    router.refresh();
  };

  const href = projectHref(project.id);

  return (
    <Box className="panel catalog-card" h="100%" pos="relative">
      <Box
        pos="absolute"
        top={6}
        right={6}
        style={{ zIndex: 1 }}
      >
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <ActionIcon
              variant="white"
              color="gray"
              aria-label={`Actions for ${project.name}`}
            >
              <IconDots size={16} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item leftSection={<IconPencil size={14} />} onClick={onEdit}>
              Edit
            </Menu.Item>
            <Menu.Item
              color="red"
              leftSection={<IconTrash size={14} />}
              onClick={onDelete}
            >
              Delete
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Box>
      <Link
        href={href}
        className="catalog-card-link"
        style={linkStyle}
        aria-label={project.name}
      >
        <PartImage src={project.image_url} alt="" ratio={16 / 9} />
      </Link>
      <Stack gap={4} p="sm">
        {renaming ? (
          <TextInput
            ref={inputRef}
            aria-label={`Name of ${project.name}`}
            value={name}
            disabled={saving}
            error={error}
            onChange={(event) => setName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                skipBlur.current = true;
                void saveName();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                cancelRename();
              }
            }}
            onBlur={() => {
              if (skipBlur.current) {
                skipBlur.current = false;
                return;
              }
              if (!saving) void saveName();
            }}
          />
        ) : (
          <Group gap={4} wrap="nowrap">
            <Text
              component={Link}
              href={href}
              fw={500}
              truncate
              style={{ ...linkStyle, flex: 1, minWidth: 0 }}
            >
              {project.name}
            </Text>
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              aria-label={`Rename ${project.name}`}
              onClick={startRename}
            >
              <IconPencil size={14} />
            </ActionIcon>
          </Group>
        )}
        <Link href={href} className="catalog-card-link" style={linkStyle}>
          <Stack gap={4}>
            {project.description && (
              <Text size="sm" c="dimmed" lineClamp={2}>
                {project.description}
              </Text>
            )}
            <Text size="xs" c="dimmed" className="tabular">
              {counts(project)}
            </Text>
          </Stack>
        </Link>
      </Stack>
    </Box>
  );
}

function ProjectFormModal({
  project,
  onClose,
}: {
  project?: Project;
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [image, setImage] = useState<string | null>(project?.image_url ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setSaving(true);
    setError(null);
    const body = {
      name: name.trim(),
      description: description.trim() || null,
      image_url: image,
    };
    try {
      await (project ? updateProject(project.id, body) : createProject(body));
    } catch (error) {
      setError(errorMessage(error));
      setSaving(false);
      return;
    }
    onClose();
    router.refresh();
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={project ? "Edit project" : "New project"}
      centered
    >
      <Stack gap="sm">
        <TextInput
          label="Name"
          required
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          data-autofocus
        />
        <Textarea
          label="Description"
          autosize
          minRows={2}
          value={description}
          onChange={(event) => setDescription(event.currentTarget.value)}
        />
        <div>
          <Text size="sm" fw={500} mb={4}>
            Image
          </Text>
          {/* One image: a new upload replaces the current one */}
          <ImageUploader
            value={image ? [image] : []}
            onChange={(update) =>
              setImage((current) => update(current ? [current] : []).at(-1) ?? null)
            }
          />
        </div>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} disabled={!name.trim()} onClick={submit}>
            {project ? "Save" : "Create project"}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function DeleteProjectModal({
  project,
  onClose,
}: {
  project: Project | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    onClose();
  };

  return (
    <ConfirmModal
      opened={project !== null}
      title={`Delete ${project?.name ?? "project"}?`}
      message={`Its ${project ? counts(project) : "units and items"} move to General. They are not deleted.`}
      confirmLabel="Delete project"
      loading={loading}
      error={error}
      onClose={close}
      onConfirm={async () => {
        if (!project) return;
        setLoading(true);
        try {
          await deleteProject(project.id);
          close();
          router.refresh();
        } catch (error) {
          setError(errorMessage(error));
        } finally {
          setLoading(false);
        }
      }}
    />
  );
}
