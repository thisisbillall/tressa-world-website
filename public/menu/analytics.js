/* Visitor analytics for the table QR menus (PostHog, same project as the
   website: see lib/analytics.ts). Tracks which dishes and drinks guests look
   at, add and search for, and from which table.

   These guests are already at the venue, so they must not count as website
   visitors: no page views are sent from here, only our own menu_ events.

   Kept apart from app.js: it only listens to the same clicks, so the menu
   works exactly the same if this file fails or is blocked. Runs only on the
   live site, never on a laptop or a preview link. No session recordings or
   click autocapture here (one menu night would use up the monthly quota). */
(() => {
  if (location.hostname !== "www.tressaworld.com") return;

  const KEY = "phc_qju9cbBwJAxEHGHgyzXDUsxeQr9oPAUBx6qKLghrDQdS";

  // Which space's menu this is, and the table from the QR code
  // (?table=12, #sky-table-12, or the one remembered for this visit).
  const pv = /^\/menu\/(soul|unwind|sky|aura)\/?$/i.exec(location.pathname);
  const space = pv ? pv[1].toLowerCase() : "all";
  const hash = /table-([a-z0-9]{1,6})$/i.exec(location.hash);
  const q = new URLSearchParams(location.search);
  const fromQr = !!(q.get("table") || q.get("t") || hash);
  const table = () => {
    try { return sessionStorage.getItem("tressa-table") || ""; } catch (e) { return ""; }
  };
  const tableNow = () => table() || q.get("table") || q.get("t") || (hash ? hash[1] : "");

  // Staff use #admin on the same page to edit the live menu: never tracked.
  const staff = () => location.hash === "#admin" || !(document.getElementById("admin") || { hidden: true }).hidden;

  const queue = [];
  let ph = null;
  const track = (event, props) => {
    if (staff()) return;
    if (ph) ph.capture(event, props); else if (queue.length < 50) queue.push([event, props]);
  };

  const s = document.createElement("script");
  s.src = "/ingest/static/array.js";
  s.async = true;
  s.crossOrigin = "anonymous";
  s.onload = () => {
    const posthog = window.posthog;
    if (!posthog || typeof posthog.init !== "function") return;
    posthog.init(KEY, {
      api_host: "/ingest",
      ui_host: "https://us.posthog.com",
      defaults: "2026-01-30",
      person_profiles: "identified_only",
      autocapture: false,
      rageclick: false,
      capture_dead_clicks: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      // Only menu_ events go out, each with its space and table. PostHog's own
      // ($pageview, $web_vitals...) would put the menus in the website numbers.
      before_send: (e) => {
        if (!e || staff() || !/^menu_/.test(e.event)) return null;
        e.properties = Object.assign({}, e.properties, { menu_space: space, table: tableNow() || null });
        return e;
      },
    });
    ph = posthog;
    for (const [event, props] of queue.splice(0)) posthog.capture(event, props);
  };
  document.head.appendChild(s);

  track("menu_opened", { from_qr: fromQr });

  // Item names come from the menu data the page already has.
  const itemName = (id) => {
    const m = window.TRESSA_MENU;
    if (!m) return id;
    for (const tab of ["kitchen", "bar"]) {
      for (const sec of (m[tab] && m[tab].sections) || []) {
        for (const it of sec.items || []) if (it && it.id === id) return it.n || id;
      }
    }
    return id;
  };
  const item = (key) => {
    const id = String(key || "").split("|")[0];
    return { item: itemName(id), item_id: id };
  };
  const listCount = () => +((document.getElementById("badge") || {}).textContent || 0) || 0;

  // Same order of checks as the menu's own click handler in app.js.
  document.addEventListener("click", (ev) => {
    const t = ev.target;
    if (!t || !t.closest || t.closest("#admin")) return;
    const a = t.closest("[data-act]");
    if (a) {
      const act = a.dataset.act;
      if (act === "add") track("menu_item_added", Object.assign(item(a.dataset.key), { source: "menu" }));
      else if (act === "pair-add") track("menu_item_added", Object.assign(item(a.dataset.key), { source: "pairing" }));
      else if (act === "plan") track("menu_plan_started");
      else if (act === "pl-add") track("menu_plan_added");
      else if (act === "server") track("menu_shown_to_server", { items: listCount() });
      else if (act === "tray") track("menu_list_opened", { items: listCount() });
      else if (act === "offers") track("menu_offers_opened");
      return;
    }
    const tb = t.closest(".tb[data-tab]");
    if (tb) { track("menu_tab_opened", { tab: tb.dataset.tab }); return; }
    const bn = t.closest("[data-bn]");
    if (bn) { track("menu_offer_opened", { offer: bn.dataset.bn }); return; }
    const off = t.closest("[data-offer]");
    if (off) { track("menu_offer_opened", { offer: off.dataset.offer }); return; }
    const it = t.closest("[data-id]");
    if (it) track("menu_item_opened", item(it.dataset.id));
  }, true);

  // What guests search for, including searches with no match (dishes they
  // expected and didn't find). Sent once they stop typing.
  const input = document.getElementById("q");
  let timer = 0, last = "";
  if (input) input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const query = input.value.trim().toLowerCase().slice(0, 60);
      if (query.length < 2 || query === last) return;
      last = query;
      const results = document.querySelectorAll("#results .it-main").length;
      track("menu_searched", { query, results });
    }, 1500);
  });
})();
