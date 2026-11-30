import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { deleteUrl, getUrl, getUrlAnalytics, updateDescription } from "./API";

type Location = { country: string; city: string; latitude: number; longitude: number; count: number };
const place = (location: { city: string; country: string }) =>
  [location.city, location.country].filter(Boolean).join(", ") || "Unknown";

function ClickMap({ locations }: { locations: Location[] }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current).setView([20, 0], 2);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 18
    }).addTo(map);
    const bounds = L.latLngBounds([]);
    for (const location of locations) {
      const latitude = Number(location.latitude), longitude = Number(location.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90
        || Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0)) continue;
      const label = document.createElement("span");
      label.textContent = `${place(location)}: ~${Number(location.count).toLocaleString()} clicks`;
      L.circleMarker([latitude, longitude], {
        radius: Math.min(30, 5 + Math.sqrt(Number(location.count))),
        color: "#aa3bff", fillOpacity: 0.5
      }).bindTooltip(label).addTo(map);
      bounds.extend([latitude, longitude]);
    }
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [35, 35], maxZoom: 8 });
    return () => { map.remove(); };
  }, [locations]);
  return <div ref={container} className="click-map" aria-label="Approximate click locations" />;
}

const dateInput = (date: Date) => date.toISOString().slice(0, 10);

export default function UrlDetails({ code }: { code: string }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const [start, setStart] = useState(() => dateInput(new Date(Date.now() - 6 * 86400000)));
  const [end, setEnd] = useState(() => dateInput(new Date()));
  const [page, setPage] = useState(0);
  const valid = Boolean(start && end && start <= end);
  const from = valid ? `${start}T00:00:00.000Z` : "";
  const to = valid ? new Date(Date.parse(`${end}T00:00:00Z`) + 86400000).toISOString() : "";
  const details = useQuery({ queryKey: ["url", code], queryFn: () => getUrl(code) });
  const analytics = useQuery({
    queryKey: ["url-analytics", code, from, to, page],
    queryFn: () => getUrlAnalytics(code, from, to, page),
    enabled: valid && !!details.data
  });
  const save = useMutation({
    mutationFn: (description: string) => updateDescription(code, description),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["url", code] });
      queryClient.invalidateQueries({ queryKey: ["urls"] });
    }
  });
  const copy = useMutation({ mutationFn: () => navigator.clipboard.writeText(`${window.location.origin}/${code}`) });
  const deletion = useMutation({
    mutationFn: () => deleteUrl(code),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["url", code] });
      queryClient.removeQueries({ queryKey: ["url-analytics", code] });
      queryClient.invalidateQueries({ queryKey: ["urls"] });
      window.location.assign("/app/my-urls");
    }
  });
  return <main className="my-urls-dashboard url-details">
    <a className="link-underline" href="/app/my-urls">← My URLs</a>
    <h1>URL details</h1>
    {details.isPending && <p role="status">Loading URL…</p>}
    {details.error && <p className="inline-error" role="alert">{details.error.message}</p>}
    {details.data && <>
      <section className="url-card">
        <a className="url-card-link" href={`/${code}`} target="_blank" rel="noopener noreferrer">{window.location.origin}/{code}</a>
        <p>Destination: <a className="link-underline" href={details.data.url} target="_blank" rel="noopener noreferrer">{details.data.url}</a></p>
        <small>Created {new Date(details.data.create_time * 1000).toLocaleDateString()}</small>
        <form onSubmit={event => { event.preventDefault(); save.mutate(draft ?? details.data.description ?? ""); }}>
          <label>Description
            <input value={draft ?? details.data.description ?? ""} onChange={event => { setDraft(event.target.value); save.reset(); }} />
          </label>
          <button className="solid-btn" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save description"}</button>
          <span role="status">{save.isSuccess ? "Description saved" : ""}</span>
          {save.error && <p role="alert" className="inline-error">{save.error.message}</p>}
        </form>
        <div className="detail-actions">
          <button className="navbar-item-solid" disabled={copy.isPending} onClick={() => copy.mutate()}>{copy.isSuccess ? "Copied!" : "Copy shortened URL"}</button>
          <button className="url-delete-btn" disabled={deletion.isPending} onClick={() => {
            if (window.confirm("Delete this shortened URL? It will stop redirecting. This cannot be undone.")) deletion.mutate();
          }}>{deletion.isPending ? "Deleting…" : "Delete URL"}</button>
        </div>
        {copy.error && <p role="alert" className="inline-error">Could not copy. Try again.</p>}
        {deletion.error && <p role="alert" className="inline-error">{deletion.error.message}</p>}
      </section>
      <section className="url-card"><h2>Total clicks</h2><strong className="click-total">{details.data.total_clicks.toLocaleString()}</strong><small>Lifetime counter, since click counting was enabled.</small></section>
      <h2>Click analytics</h2>
      <div className="analytics-filters">
        <label>From (UTC)<input type="date" value={start} onChange={event => { setStart(event.target.value); setPage(0); }} /></label>
        <label>Through (UTC)<input type="date" value={end} onChange={event => { setEnd(event.target.value); setPage(0); }} /></label>
        <button className="navbar-item-solid" disabled={!valid || analytics.isFetching} onClick={() => {
          analytics.refetch(); details.refetch();
        }}>Refresh</button>
      </div>
      {!valid && <p role="alert" className="inline-error">Choose a valid date range.</p>}
      <p>Analytics Engine data may be delayed, sampled, or outside retention. Rows represent recorded events, not a complete audit log. Map counts are sampling-adjusted estimates; only the top 1,000 location groups are shown. Locations are approximate.</p>
      {analytics.isFetching && <p role="status">Loading analytics…</p>}
      {analytics.error && <p role="alert" className="inline-error">{analytics.error.message}</p>}
      {valid && analytics.data && <>
        <section className="analytics-section">
          <h2>Where clicks happen</h2>
          <ClickMap locations={analytics.data.locations} />
          <p><small>Map tiles are loaded from OpenStreetMap. Unknown coordinates aren’t mapped.</small></p>
          {analytics.data.locations.length === 0 ? <p className="empty-state">No location data in this date range.</p> : <div className="analytics-table-wrap">
            <table><caption>Locations in selected date range</caption><thead><tr><th>Location</th><th>Estimated clicks</th></tr></thead>
              <tbody>{analytics.data.locations.map((location, index) => <tr key={index}><td>{place(location)}</td><td>{Number(location.count).toLocaleString()}</td></tr>)}</tbody>
            </table>
          </div>}
        </section>
        <section className="analytics-section">
          <h2>Individual click events</h2>
          <div className="analytics-table-wrap">
            <table><caption>Newest first · Times shown in UTC</caption>
              <thead><tr><th>Time</th><th>Location</th><th>Referrer</th><th>User agent</th></tr></thead>
              <tbody>{analytics.data.events.map((event, index) => <tr key={index}>
                <td>{event.timestamp}</td><td>{place(event)}</td><td>{event.referrer || "Direct / unknown"}</td><td>{event.user_agent || "Unknown"}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {analytics.data.events.length === 0 && <p className="empty-state">No click events on this page.</p>}
          <nav className="detail-actions" aria-label="Click event pages">
            <button className="navbar-item-solid" disabled={page === 0 || analytics.isFetching} onClick={() => setPage(value => value - 1)}>Previous</button>
            <span>Page {page + 1}</span>
            <button className="navbar-item-solid" disabled={!analytics.data.hasMore || analytics.isFetching || page >= 10000} onClick={() => setPage(value => value + 1)}>Next</button>
          </nav>
        </section>
      </>}
    </>}
  </main>;
}
