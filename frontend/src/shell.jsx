import { UIIcon } from "./ui-icons.jsx";
import React, { useEffect, useRef } from "react";
import { observer } from "mobx-react-lite";
import { catalog, library, ui, actions } from "./stores/index.js";
import { MODEL_STAGES } from "./model-progress.js";
import { count } from "./common.jsx";
import { CatalogList } from "./catalog.jsx";
import { CatalogFilters, CatalogActiveFilters } from "./catalog-filters.jsx";
import { ConnectedPurchases, ConnectedBoxDetail } from "./purchases.jsx";
import { StaticShell } from "./shell-static.jsx";
export const Navigation = observer(function Navigation() {
  const items = [
    ["tournaments", "00", "Tournaments"],
    ["all", "01", "Characters"],
    ["mine", "03", "My Collection"],
    ["rosters", "04", "Rosters"],
    ["calculator", "07", "Calculator"],
    ["battle", "08", "Battle"],
    ...(["127.0.0.1", "localhost"].includes(location.hostname)
      ? [["game", "10", "Game"]]
      : []),
    ["purchases", "09", "Planned Purchases"],
    ["album", "11", "Tactics Album"],
    ["releases", "12", "Releases"],
  ];
  const selected =
    ui.screen === "catalog" ? (catalog.onlyOwned ? "mine" : "all") : ui.screen;
  const navRef = useRef(null);
  useEffect(() => {
    const nav = navRef.current;
    const revealCurrent = () => {
      const active = nav.querySelector('[aria-current="page"]');
      if (!active || getComputedStyle(nav).flexDirection !== "row") return;
      const frame = nav.getBoundingClientRect(),
        item = active.getBoundingClientRect();
      // Scroll only the navigation strip, never the page or a user's open editor.
      if (item.right > frame.right - 12)
        nav.scrollLeft += item.right - frame.right + 12;
      else if (item.left < frame.left + 12)
        nav.scrollLeft += item.left - frame.left - 12;
    };
    revealCurrent();
    const resize = new ResizeObserver(revealCurrent);
    resize.observe(nav);
    return () => resize.disconnect();
  }, [selected, ui.collapsed]);
  return (
    <nav ref={navRef} aria-label="App sections">
      {items.map(([id, index, label]) => (
        <button
          key={id}
          disabled={!ui.ready}
          className={"nav-item" + (selected === id ? " selected" : "")}
          aria-current={selected === id ? "page" : undefined}
          data-action={id}
          onClick={(event) => {
            event.stopPropagation();
            actions.navigate(id);
          }}
        >
          <span>{index}</span>
          {label}
          {id === "purchases" && (
            <b
              id="purchase-nav-count"
              className="purchase-nav-count"
              hidden={!library.wishlist.size}
            >
              {library.wishlist.size}
            </b>
          )}
        </button>
      ))}
      <button
        className="mobile-data quiet"
        data-action="data"
        onClick={(event) => {
          event.stopPropagation();
          actions.showData();
        }}
      >
        Data
      </button>
    </nav>
  );
});
export const SidebarToggle = observer(function SidebarToggle() {
  useEffect(
    () =>
      document.documentElement.classList.toggle(
        "sidebar-is-collapsed",
        ui.collapsed,
      ),
    [],
  );
  return (
    <button
      id="sidebar-toggle"
      className="sidebar-toggle"
      type="button"
      aria-controls="app-sidebar"
      aria-expanded={!ui.collapsed}
      aria-label={ui.collapsed ? "Expand menu" : "Collapse menu"}
      title={ui.collapsed ? "Expand menu" : "Collapse menu"}
      onClick={ui.toggleSidebar}
    >
      <UIIcon name="menu" />
    </button>
  );
});
export const ThemeToggle = observer(function ThemeToggle() {
  const label =
    ui.theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={label}
      title={label}
      onClick={ui.toggleTheme}
    >
      <UIIcon name={ui.theme === "dark" ? "sun" : "moon"} />
    </button>
  );
});
export const CatalogPanel = observer(function CatalogPanel() {
  const f = (name, event) =>
    catalog.setFilter(
      name,
      event.target.type === "checkbox"
        ? event.target.checked
        : event.target.value,
    );
  return (
    <>
      <div className="heading">
        <div>
          <span className="eyebrow">01 / Catalog</span>
          <h1 id="page-title">
            {catalog.onlyOwned ? "My Collection" : "Characters"}
          </h1>
          <p>Find a character, inspect their card, and track models in your collection.</p>
        </div>
        <span className="stage-label">On this device</span>
      </div>
      <div className="catalog-tools">
        <label className="search-label">
          <span className="sr-only">
            Search by name, alter ego, affiliation, or tag
          </span>
          <input
            id="search"
            type="search"
            placeholder="Name, alter ego, affiliation, or #tag…"
            autoComplete="off"
            value={catalog.query}
            disabled={!ui.ready}
            onChange={(e) => f("query", e)}
          />
          <kbd>/</kbd>
        </label>
        <div className="filter-row">
          <label>
            Affiliation
            <select
              id="affiliation"
              aria-label="Affiliation"
              value={catalog.affiliation}
              onChange={(e) => {
                e.stopPropagation();
                f("affiliation", e);
              }}
            >
              <option value="">
                {catalog.filters.affiliations.length
                  ? `Selected in panel: ${catalog.filters.affiliations.length}`
                  : "All affiliations"}
              </option>
              {catalog.affiliations.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label>
            Threat
            <select
              id="threat"
              aria-label="Threat"
              value={catalog.threat}
              onChange={(e) => {
                e.stopPropagation();
                f("threat", e);
              }}
            >
              <option value="">Any Threat</option>
              {catalog.threats.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Model stage
            <select
              id="model-stage"
              aria-label="Model stage"
              value={catalog.filters.hobbyStage}
              onChange={(e) =>
                catalog.setAdvanced("hobbyStage", e.target.value)
              }
            >
              <option value="">Any stage</option>
              <option value="unset">Unmarked (owned)</option>
              {MODEL_STAGES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="check only-owned">
            <input
              id="only-owned"
              type="checkbox"
              checked={catalog.onlyOwned}
              onChange={(e) => {
                e.stopPropagation();
                f("onlyOwned", e);
                actions.catalogMode(catalog.onlyOwned);
              }}
            />
            Owned
          </label>
          <button
            className="quiet"
            data-action="reset"
            onClick={(e) => {
              e.stopPropagation();
              catalog.reset();
              actions.catalogMode(false);
            }}
          >
            Reset
          </button>
        </div>
        <CatalogFilters />
        <CatalogActiveFilters />
      </div>
      <div className="list-heading">
        <span id="result" role="status" aria-live="polite">
          {catalog.error
            ? "Catalog unavailable"
            : !ui.ready
              ? "Loading catalog…"
              : `${count(catalog.filtered.length, "entry", "entries")}${catalog.onlyOwned ? " · owned" : ""}${catalog.filters.sort === "name" ? " · A–Z" : ""}`}
        </span>
        <span className="column-note">
          Character / version <span>Threat</span>
          <span>Collection</span>
        </span>
      </div>
      <div
        id="characters"
        role="region"
        className="character-list"
        aria-label="Character list"
      >
        {ui.ready ? (
          <CatalogList />
        ) : catalog.error ? (
          <div className="empty">
            <h3>Failed to load catalog</h3>
            <p>{catalog.error}</p>
            <button id="retry-load" onClick={() => actions.retry()}>
              Retry
            </button>
          </div>
        ) : null}
      </div>
      <footer className="catalog-footer">
        Game versions and forms are shown separately. Card text matches Jarvis
        Protocol.
      </footer>
    </>
  );
});
export const Sidebar = observer(function Sidebar({ children }) {
  return (
    <aside id="app-sidebar" className="sidebar" hidden={ui.collapsed}>
      {children}
    </aside>
  );
});
export const Toast = observer(function Toast() {
  return (
    <div
      id="toast"
      role="status"
      aria-live="polite"
      className={ui.toast ? "show" : ""}
    >
      {ui.toast}
    </div>
  );
});
export const SourceDate = observer(function SourceDate() {
  return <small id="source-date">{ui.sourceDate}</small>;
});
export function AppShell() {
  return <StaticShell />;
}

export const Screen = observer(function Screen({ name, children, ...props }) {
  return (
    <section
      {...props}
      aria-label={
        {
          catalog: "Characters",
          rosters: "Rosters",
          calculator: "Combat Calculator",
          battle: "Battle",
          game: "Game",
          tournaments: "Tournament Archive",
          purchases: "Planned Purchases",
          album: "Tactics Album",
          releases: "Releases",
        }[name]
      }
      hidden={ui.screen !== name}
    >
      {children}
    </section>
  );
});
