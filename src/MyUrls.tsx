import { useEffect, useState } from "react";
import { deleteUrl, getUrls, updateDescription } from "./API";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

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
  const copy = useMutation({
    mutationFn: (code: string) => navigator.clipboard.writeText(`${window.location.origin}/${code}`)
  });

  const { data: urls = [], isPending, error } = useQuery({
    queryKey: ["urls", 0],
    queryFn: () => getUrls(0)
  });

  const queryClient = useQueryClient();
  const deletion = useMutation({
    mutationFn: deleteUrl,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["urls"] })
    }
  })

  if (isPending) {
    return <main>Loading URLS...</main>
  }

  if (error) {
    return <main><span className="inline-error">Error: {error.message}</span></main>
  }

  return (
    <main className="my-urls-dashboard">
      <header className="my-urls-header">
        <h1>My URLs</h1>
        <span className="url-count" aria-label={`${urls.length} URLs`}>
          {urls.length} {urls.length === 1 ? "URL" : "URLs"}
        </span>
      </header>

      {urls.length === 0 ? (
        <p className="empty-state">You haven't created any URLs yet.</p>
      ) : (
        <ul className="url-list">
          {urls.map((urlObj) => {
            const timestamp = urlObj.create_time * 1000;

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
                  <small>Created {new Date(timestamp).toLocaleDateString()}</small>
                  <button type="button" className="url-delete-btn" aria-label={`Delete ${urlObj.url}`}
                    disabled={deletion.isPending}
                    onClick={() => {
                      if (urlObj.code) deletion.mutate(urlObj.code)
                    }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  )


}
