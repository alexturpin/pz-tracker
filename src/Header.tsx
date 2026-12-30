import { Link } from "@tanstack/react-router";

export function Header() {
  return (
    <header className="site-header">
      <div className="nav-row">
        <Link className="brand" to="/" aria-label="PZ Tracker home">
          <img src="/crate.svg" width={40} height={40} alt="" />
          <span>
            <b>PZ</b> TRACKER
          </span>
        </Link>
      </div>
    </header>
  );
}
