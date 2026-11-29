"use client";

import { useEffect, useState } from "react";

import { defaultOrderHistoryFilters, readOrderHistoryFilters, writeOrderHistoryFilters } from "@/shared/lib/order-history";
import type { OrderHistoryFilters } from "@/shared/lib/order-history";

type LocationState = { page: number; filters: OrderHistoryFilters };

function readLocation(): LocationState {
  const params = new URLSearchParams(window.location.search);
  const rawPage = Number(params.get("page"));
  return {
    page: Number.isInteger(rawPage) && rawPage > 0 && rawPage <= 10000 ? rawPage : 1,
    filters: readOrderHistoryFilters(params),
  };
}

export function useOrderHistoryLocation(admin = false) {
  const [state, setState] = useState<LocationState>({ page: 1, filters: defaultOrderHistoryFilters });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => { setState(readLocation()); setReady(true); };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function update(next: LocationState) {
    const params = writeOrderHistoryFilters(new URLSearchParams(window.location.search), next.filters);
    if (next.page > 1) params.set("page", String(next.page)); else params.delete("page");
    if (admin) params.set("tab", "orders");
    const search = params.toString();
    window.history.pushState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}`);
    setState(next);
  }

  return {
    ...state,
    ready,
    setPage: (page: number) => update({ ...state, page }),
    setFilters: (filters: OrderHistoryFilters) => update({ page: 1, filters }),
  };
}
