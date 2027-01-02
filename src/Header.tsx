import { ActionIcon } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconLink } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    notifications.show({
      id: "copied",
      title: "Link copied",
      message: "Anyone with this link can edit the tracker.",
      icon: <IconCheck aria-hidden="true" size={18} />,
    });
  } catch {
    notifications.show({
      id: "copy-error",
      color: "red",
      message: "Copy the tracker link from your address bar.",
    });
  }
}

export function Header({ trackerName, children }: { trackerName?: string; children?: ReactNode }) {
  return (
    <header className="site-header">
      <div className="nav-row">
        <Link className="brand" to="/" aria-label="PZ Tracker home">
          <img src="/crate.svg" width={40} height={40} alt="" />
          <span>
            <b>PZ</b> TRACKER
          </span>
        </Link>
        {trackerName && (
          <>
            <h1 className="tracker-name" title={trackerName}>
              {trackerName}
            </h1>
            {children}
            <ActionIcon
              size={36}
              aria-label="Copy link"
              title="Copy link"
              onClick={() => void copyLink()}
            >
              <IconLink size={20} aria-hidden="true" />
            </ActionIcon>
          </>
        )}
      </div>
    </header>
  );
}
