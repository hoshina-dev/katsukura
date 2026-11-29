import { Stack } from "@mantine/core";

import { PageHeader } from "@/components/backoffice/PageHeader";

import { AddPartForm } from "./AddPartForm";

export default function NewUnitPage() {
  return (
    <Stack gap="lg">
      <PageHeader trail={[{ href: "/units", label: "Units" }]} title="New unit" />
      <AddPartForm />
    </Stack>
  );
}
