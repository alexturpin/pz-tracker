import { useEffect, useState } from "react";
import { maxAge, positionSchema, type Player } from "../map/positions";
import { notifications } from "@mantine/notifications";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { editTracker, readTracker } from "./functions";
import { snapshotSchema, type TrackerAction, type TrackerSnapshot } from "./model";

export const trackerQuery = (id: string) =>
  queryOptions({
    queryKey: ["tracker", id],
    queryFn: () => readTracker({ data: id }),
    staleTime: Infinity,
    retry: false,
  });

function publish(previous: TrackerSnapshot | null | undefined, next: TrackerSnapshot) {
  // The RPC reply and the WebSocket notification can arrive in either order.
  return previous && previous.revision >= next.revision ? previous : next;
}

export function useTracker(id: string, map: boolean) {
  const [players, setPlayers] = useState<Player[]>([]);
  const client = useQueryClient();
  const { data: tracker } = useSuspenseQuery(trackerQuery(id));
  const edit = useServerFn(editTracker);

  useEffect(() => {
    const url = new URL(`/t/${id}/live`, window.location.href);
    if (map) url.searchParams.set("map", "1");
    let expiry: number | undefined;
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    let socket: WebSocket | undefined;
    let timer: number | undefined;
    let attempts = 0;

    function connect() {
      window.clearTimeout(timer);
      if (socket && socket.readyState < WebSocket.CLOSING) return;
      const connection = new WebSocket(url);
      socket = connection;
      connection.onmessage = ({ data }) => {
        if (socket !== connection) return;
        try {
          const message = JSON.parse(data);
          if (map && message.type === "positions") {
            const next = positionSchema.parse({ players: message.players });
            setPlayers(next.players);
            window.clearTimeout(expiry);
            expiry = window.setTimeout(() => setPlayers([]), maxAge);
            return;
          }
          const next = snapshotSchema.parse(message);
          client.setQueryData(trackerQuery(id).queryKey, (prev) => publish(prev, next));
          attempts = 0;
        } catch {
          connection.close(4000, "Invalid tracker data");
        }
      };
      connection.onclose = () => {
        if (socket !== connection) return;
        timer = window.setTimeout(connect, Math.min(15000, 500 * 2 ** attempts++));
      };
    }
    function disconnect() {
      window.clearTimeout(expiry);
      setPlayers([]);
      window.clearTimeout(timer);
      socket?.close();
      socket = undefined;
    }
    connect();
    window.addEventListener("online", connect);
    window.addEventListener("pagehide", disconnect);
    window.addEventListener("pageshow", connect);
    return () => {
      disconnect();
      window.removeEventListener("online", connect);
      window.removeEventListener("pagehide", disconnect);
      window.removeEventListener("pageshow", connect);
    };
  }, [client, id, map]);

  async function send(action: TrackerAction) {
    try {
      const next = await edit({ data: { id, action } });
      if (!next) throw new Error("Tracker unavailable");
      client.setQueryData(trackerQuery(id).queryKey, (prev) => publish(prev, next));
    } catch (error) {
      notifications.show({
        id: "save-failed",
        color: "red",
        title: "Couldn’t confirm the edit",
        message: "Check your connection and the list before trying again.",
      });
      throw error;
    }
  }
  return { tracker, send, players };
}
