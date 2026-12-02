import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getUrlAnalytics } from "./API";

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


type DailyClicks = { date: string; count: number };
const dateLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
  month: "short", day: "numeric", timeZone: "UTC"
});

function ClickChart({ days }: { days: DailyClicks[] }) {
  const max = Math.max(1, ...days.map(day => day.count));
  const ceiling = Math.ceil(max / 4) * 4;
  const width = 680, height = 240, left = 55, bottom = 205, top = 15;
  const step = (width - left - 12) / days.length;
  const ticks = [...new Set([0, Math.floor((days.length - 1) / 2), days.length - 1])];
  return <>
    <svg className="click-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Daily clicks from ${days[0]?.date} to ${days.at(-1)?.date}, UTC`}>
      {[0, 1, 2, 3, 4].map(tick => {
        const y = bottom - (bottom - top) * tick / 4;
        return <g key={tick}>
          <line x1={left} x2={width - 12} y1={y} y2={y} className="chart-grid" />
          <text x={left - 8} y={y + 4} textAnchor="end">{(ceiling * tick / 4).toLocaleString()}</text>
        </g>;
      })}
      {days.map((day, index) => {
        const barHeight = day.count / ceiling * (bottom - top);
        return <rect key={day.date} x={left + index * step + step * 0.12} y={bottom - barHeight}
          width={step * 0.76} height={barHeight} className="chart-bar">
          <title>{dateLabel(day.date)}: {day.count.toLocaleString()} clicks</title>
        </rect>;
      })}
      {ticks.map(index => <text key={index} x={left + (index + 0.5) * step} y={height - 10}
        textAnchor={index === 0 ? "start" : index === days.length - 1 ? "end" : "middle"}>
        {dateLabel(days[index]!.date)}
      </text>)}
    </svg>
    {days.every(day => day.count === 0) && <p>No clicks recorded in this period.</p>}
    <details className="chart-data"><summary>View daily click counts</summary>
      <div className="analytics-table-wrap"><table><caption>Daily clicks (UTC)</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Estimated clicks</th></tr></thead>
        <tbody>{days.map(day => <tr key={day.date}><th scope="row">{day.date}</th><td>{day.count.toLocaleString()}</td></tr>)}</tbody>
      </table></div>
    </details>
  </>;
}

export default function UrlDetails({ code }: { code: string }) {
  const [week, setWeek] = useState(false);
  const analytics = useQuery({ queryKey: ["url-analytics", code], queryFn: () => getUrlAnalytics(code) });
  const data = analytics.data;
  return <div className="url-details" id={`details-${code}`}>
    <section className="analytics-section" aria-labelledby={`clicks-${code}`}>
      <div className="analytics-heading">
        <h2 id={`clicks-${code}`}>Clicks over time</h2>
        <button type="button" className="navbar-item-solid" aria-pressed={week} onClick={() => setWeek(value => !value)}>
          {week ? "Show three months" : "Show one week"}
        </button>
      </div>
      <p>{week ? "Last seven days" : "Last three months"} · Daily clicks in UTC · Counts are estimates; data may be delayed. The first and current days may be partial.</p>
      {analytics.isPending && <p role="status">Loading analytics…</p>}
      {analytics.error && <div role="alert"><p className="inline-error">{analytics.error.message}</p>
        <button type="button" className="navbar-item-solid" disabled={analytics.isFetching} onClick={() => analytics.refetch()}>Retry</button>
      </div>}
      {data && <ClickChart days={week ? data.daily.slice(-7) : data.daily} />}
    </section>
    {data && <>
      <section className="analytics-section" aria-labelledby={`map-${code}`}>
        <h2 id={`map-${code}`}>Click Location Map</h2>
        <p>Approximate locations for the top 1,000 location groups over the last three months, with estimated click counts and unknown coordinates omitted.</p>
        <ClickMap locations={data.locations} />
        {data.locations.length === 0 && <p>No location data recorded in this period.</p>}
      </section>
      <section className="analytics-section" aria-labelledby={`browsers-${code}`}>
        <h2 id={`browsers-${code}`}>Most common browsers</h2>
        <div className="analytics-table-wrap"><table>
          <caption>Last three months · Estimated clicks</caption>
          <thead><tr><th scope="col">Browser</th><th scope="col">Clicks</th></tr></thead>
          <tbody>{data.browsers.map(row => <tr key={row.browser}><th scope="row">{row.browser}</th><td>{Number(row.count).toLocaleString()}</td></tr>)}</tbody>
        </table></div>
        {data.browsers.length === 0 && <p>No browser data recorded in this period.</p>}
      </section>
    </>}
  </div>;
}
