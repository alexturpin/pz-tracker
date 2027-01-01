import { useEffect } from "react";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { Button, Skeleton, Stack, Title } from "@mantine/core";
import { trackerQuery, useTracker } from "../tracker/live";
import { trackerIdSchema } from "../tracker/model";
import { rememberTracker } from "../tracker/recent";
import { TrackerPage } from "../tracker/TrackerPage";
import { trackerSearch } from "../tracker/trackerSearch";
import { Header } from "../Header";

export const Route = createFileRoute("/t/$id")({
  validateSearch: trackerSearch,
  loader: async ({ params, context }) => {
    if (!trackerIdSchema.safeParse(params.id).success) throw notFound();
    const tracker = await context.queryClient.ensureQueryData(trackerQuery(params.id));
    if (!tracker) throw notFound();
    return { name: tracker.name };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.name} · PZ Tracker` : "PZ Tracker" }],
  }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  component: TrackerRoute,
  pendingComponent: () => (
    <>
      <Header />
      <Stack component="main" className="tracker">
        <Skeleton height={48} width="30%" />
        <Skeleton height={54} />
        <Skeleton height={180} />
      </Stack>
    </>
  ),
  errorComponent: () => (
    <>
      <Header />
      <Stack component="main" className="tracker" align="start">
        <Title>Couldn’t load tracker</Title>
        <Button onClick={() => location.reload()}>Try again</Button>
      </Stack>
    </>
  ),
});

function TrackerRoute() {
  const { id } = Route.useParams();
  const { name } = Route.useLoaderData();
  // A preloaded link isn't a visit. Record it only once the page mounts.
  useEffect(() => rememberTracker(id, name), [id, name]);
  return (
    <>
      <Header trackerName={name} />
      <ConnectedTracker key={id} id={id} />
    </>
  );
}
function ConnectedTracker({ id }: { id: string }) {
  const map = Route.useSearch({ select: (s) => !!s.map });
  const { tracker, send, players } = useTracker(id, map);
  if (!tracker) throw notFound();
  return <TrackerPage tracker={tracker} send={send} players={players} />;
}
