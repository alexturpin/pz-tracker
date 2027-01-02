import { useState } from "react";
import { ActionIcon, Menu, UnstyledButton } from "@mantine/core";
import { useClickOutside } from "@mantine/hooks";
import { IconCurrentLocation, IconCurrentLocationFilled, IconUsers } from "@tabler/icons-react";
import type { Player } from "./positions";
import styles from "./WorldMap.module.css";

type PlayerProps = {
  players: Player[];
  following?: string;
  follow: (name?: string) => void;
};

export function FollowButton({
  players,
  following,
  follow,
  preferred,
}: PlayerProps & { preferred?: string }) {
  const target =
    players.find((p) => p.name === preferred) ??
    (!preferred && players.length === 1 ? players[0] : undefined);
  const label = following
    ? "Stop following " + following
    : target
      ? "Follow " + target.name
      : "Follow a player";
  if (!following && !target) {
    return (
      <Menu position="left-end" width={190} withinPortal>
        <Menu.Target>
          <ActionIcon size={38} variant="default" title={label} aria-label={label}>
            <IconCurrentLocation size={20} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown className={styles.playerMenu}>
          {players.map((p) => (
            <Menu.Item key={p.name} onClick={() => follow(p.name)}>
              {p.name}
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    );
  }
  return (
    <ActionIcon
      size={38}
      variant={following ? "filled" : "default"}
      title={label}
      aria-label={label}
      aria-pressed={!!following}
      onClick={() => follow(following ? undefined : target?.name)}
    >
      {following ? <IconCurrentLocationFilled size={21} /> : <IconCurrentLocation size={20} />}
    </ActionIcon>
  );
}

export function PlayerList({
  players,
  following,
  follow,
  jump,
}: PlayerProps & { jump: (p: Player) => void }) {
  const [open, setOpen] = useState(false);
  const roster = useClickOutside<HTMLElement>(() => setOpen(false), null, undefined, open);
  return (
    <aside
      ref={roster}
      className={styles.roster}
      aria-label="Players"
      data-open={open}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setOpen(false);
          roster.current?.querySelector("button")?.focus();
        }
      }}
    >
      <UnstyledButton
        className={styles.playerCount}
        aria-label={`Players (${players.length})`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <IconUsers size={18} /> {players.length}
      </UnstyledButton>
      <div className={styles.playerList}>
        {players.map((p) => {
          const active = following === p.name;
          const label = (active ? "Stop following " : "Follow ") + p.name;
          return (
            <div key={p.name} className={styles.playerRow} data-active={active}>
              <UnstyledButton
                className={styles.jump}
                aria-label={"Jump to " + p.name}
                title={p.name}
                onClick={() => {
                  setOpen(false);
                  jump(p);
                }}
              >
                <span>{p.name}</span>
              </UnstyledButton>
              <ActionIcon
                variant="subtle"
                size={36}
                color={active ? "amber" : "gray"}
                title={label}
                aria-label={label}
                aria-pressed={active}
                onClick={() => {
                  setOpen(false);
                  follow(active ? undefined : p.name);
                }}
              >
                {active ? (
                  <IconCurrentLocationFilled size={18} />
                ) : (
                  <IconCurrentLocation size={18} />
                )}
              </ActionIcon>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
