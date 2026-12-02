import { useEffect, useState } from "react";
import { deleteUrl, getUrls, updateDescription } from "./API";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import UrlDetails from "./UrlDetails";

function DescriptionInput({ code, description }: { code: string, description: string | null }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const queryClient = useQueryClient();
  const { mutateAsync: save } = useMutation({
    mutationFn: (value: string) => updateDescription(code, value),
    // Keep writes in order if typing continues during a slow request.
    scope: { id: `description-${code}` },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["urls"] }); }
  });

  useEffect(() => {
    if (draft === null) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        await save(draft);
        if (active) setStatus("Saved");
      } catch {
        if (active) setStatus("Could not save. Edit to retry.");
      }
    }, 1000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [draft, save]);

  return (
    <div className="url-description">
      <input
        type="text"
        aria-label={`Description for ${code}`}
        placeholder="Add a description..."
        value={draft ?? description ?? ""}
        onChange={(event) => {
          setDraft(event.target.value);
          setStatus("Saving...");
        }}
      />
      <small role="status">{status}</small>
    </div>
  );
}

export default function MyUrls() {
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [confirmation, setConfirmation] = useState<{ code: string, expires: number } | null>(null);

  useEffect(() => {
    if (!confirmation) return;
    const timer = window.setTimeout(() => setConfirmation(null), 1000);
    return () => window.clearTimeout(timer);
  }, [confirmation]);

  const copy = useMutation({
    mutationFn: (code: string) => navigator.clipboard.writeText(`${window.location.origin}/${code}`)
  });

  const { data, isPending, isFetching, error } = useQuery({
    queryKey: ["urls", page],
    queryFn: () => getUrls(page)
  });
  const urls = data?.urls ?? [];

  const queryClient = useQueryClient();
  const deletion = useMutation({
    mutationFn: deleteUrl,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["urls"] })
    }
  })

  // Adjust before rendering an empty page after its final URL was deleted.
  if (data && data.urls.length === 0 && page > 0 && !isFetching) {
    setPage(page - 1);
  }

  return (
    <main className="my-urls-dashboard">
      <header className="my-urls-header">
        <h1>My URLs</h1>
        {data && <span className="url-count">
          {urls.length} {urls.length === 1 ? "URL" : "URLs"} on this page
        </span>}
      </header>

      {isPending ? <p role="status">Loading URLs...</p> : error ? (
        <p className="inline-error" role="alert">Error: {error.message}</p>
      ) : urls.length === 0 && page === 0 ? (
        <p className="empty-state">You haven't created any URLs yet.</p>
      ) : (
        <ul className="url-list">
          {urls.map((urlObj) => {
            const timestamp = urlObj.create_time * 1000;
            const confirming = confirmation?.code === urlObj.code;
            const deleting = deletion.isPending && deletion.variables === urlObj.code;

            return (
              <li className="url-card" key={urlObj.code ?? urlObj.url}>
                {urlObj.code && <DescriptionInput code={urlObj.code} description={urlObj.description} />}
                <div className="url-card-destination">
                  <a className="url-card-link" href={urlObj.url} target="_blank" rel="noopener noreferrer">{urlObj.url}</a>
                  {urlObj.code && (
                    <button type="button" className="url-card-copy-btn" onClick={() => copy.mutate(urlObj.code!)}>
                      <span aria-live="polite">
                        {copy.variables === urlObj.code && copy.isSuccess ? "Copied!"
                          : copy.variables === urlObj.code && copy.isError ? "Copy failed. Try again."
                          : "Copy Shortened URL"}
                      </span>
                    </button>
                  )}
                </div>
                <div className="url-card-footer">
                  <small>
                    <span title={new Date(timestamp).toLocaleString(undefined, { timeZoneName: "short" })}>
                      Created {new Date(timestamp).toLocaleDateString()}
                    </span>
                    {" · "}{urlObj.total_clicks.toLocaleString()} {urlObj.total_clicks === 1 ? "Click" : "Clicks"}
                    {urlObj.code && <> · <button type="button" className="link-underline url-details-toggle"
                      aria-expanded={expandedCode === urlObj.code} aria-controls={`details-${urlObj.code}`}
                      onClick={() => setExpandedCode(current => current === urlObj.code ? null : urlObj.code)}>
                      {expandedCode === urlObj.code ? "Hide details" : "Details"}
                    </button></>}
                  </small>
                  <button type="button" className={`url-delete-btn${confirming ? " url-delete-confirm" : ""}`}
                    aria-label={`${deleting ? "Deleting" : confirming ? "Confirm deletion of" : "Delete"} ${urlObj.url}`}
                    disabled={deletion.isPending}
                    onClick={() => {
                      if (!urlObj.code) return;
                      if (confirmation?.code === urlObj.code && Date.now() < confirmation.expires) {
                        setConfirmation(null);
                        deletion.mutate(urlObj.code);
                      } else {
                        setConfirmation({ code: urlObj.code, expires: Date.now() + 1000 });
                      }
                    }}
                  >
                    <span aria-live="polite">{deleting ? "Deleting..." : confirming ? "Confirm Deletion?" : "Delete"}</span>
                  </button>
                </div>
                {urlObj.code && expandedCode === urlObj.code && <UrlDetails code={urlObj.code} />}
              </li>
            );
          })}
        </ul>
      )}
      {deletion.error && <p className="inline-error" role="alert">{deletion.error.message}</p>}
      <nav className="detail-actions" aria-label="URL pages">
        <button type="button" className="navbar-item-solid" disabled={page === 0 || isFetching || deletion.isPending}
          onClick={() => { setExpandedCode(null); setConfirmation(null); setPage(value => value - 1); }}>Previous</button>
        <span aria-live="polite">Page {page + 1}</span>
        <button type="button" className="navbar-item-solid" disabled={!data?.hasMore || isFetching || deletion.isPending}
          onClick={() => { setExpandedCode(null); setConfirmation(null); setPage(value => value + 1); }}>Next</button>
      </nav>
    </main>
  )


}
