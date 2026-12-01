import { useRef, useState } from "react"
import { useFormStatus } from "react-dom"
import { shortenUrl } from "./API"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import QRCode from "qrcode"

const SubmitButtons = ({ isSuccessState, createQrCode }: {
  isSuccessState: boolean
  createQrCode: (formData: FormData) => Promise<void>
}) => {
  const { pending } = useFormStatus()
  return (
    <>
      <button className="url-copy-btn solid-btn" disabled={pending || isSuccessState}>
        {pending ? "Please wait..." : isSuccessState ? "URL Copied!" : "Copy Shortened URL"}
      </button>
      <button className="qr-code-btn" formAction={createQrCode} disabled={pending}>
        {pending ? "Please wait..." : "Create QR Code"}
      </button>
    </>
  )
}

export default function Home() {

  const [isSuccessState, setSuccessState] = useState(false)
  const [urlField, setUrlField] = useState("")
  const [errorMessage, setError] = useState("")
  const [qrCode, setQrCode] = useState<{ image: string, url: string, code: string } | null>(null)
  const shortenedUrls = useRef(new Map<string, string>())

  const queryClient = useQueryClient()
  const shorten = useMutation({
    mutationFn: shortenUrl,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["urls"] })
    }
  })

  const submitUrl = async (formData: FormData, output: "copy" | "qr") => {
    const submitted = formData.get("url") as string
    setUrlField(submitted) // Preserve the URL when React resets the form after submission.
    setError("")
    setSuccessState(false)
    setQrCode(null)
    const url = URL.parse(submitted);
    if (!url) return;
    if (url.host == window.location.host) {
      setError("Enter a URL that is not already on this site.")
      return
    }

    try {
      let code = shortenedUrls.current.get(url.href)
      if (!code) {
        const data = await shorten.mutateAsync(submitted)
        code = data.code
        shortenedUrls.current.set(url.href, code)
      }
      const shortUrl = `${window.location.origin}/${code}`
      if (output === "qr") {
        const image = await QRCode.toDataURL(shortUrl, {
          width: 320,
          margin: 4,
          errorCorrectionLevel: "M"
        })
        setQrCode({ image, url: shortUrl, code })
      } else {
        await navigator.clipboard.writeText(shortUrl)
        setSuccessState(true)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create shortened URL")
    }
  }

  const copyShortenedUrl = (formData: FormData) => submitUrl(formData, "copy")
  const createQrCode = (formData: FormData) => submitUrl(formData, "qr")

  return (
    <main>
      <h1>URL Shortener</h1>
      <form action={copyShortenedUrl}>
        <input type="url" name="url" placeholder="Enter Link" className="url-input" spellCheck="false" defaultValue={urlField} onChange={() => {
          setSuccessState(false)
          setError("");
          setQrCode(null)
        }} required />
        {errorMessage && <span className="inline-error" role="alert">Error: {errorMessage}</span>}
        <SubmitButtons isSuccessState={isSuccessState} createQrCode={createQrCode} />
      </form>
      {qrCode && (
        <section className="qr-code-result" aria-label="Generated QR code" aria-live="polite">
          <img src={qrCode.image} alt={`QR code for ${qrCode.url}`} width={320} height={320} />
          <a className="link-underline" href={qrCode.url}>{qrCode.url}</a>
          <a className="solid-btn" href={qrCode.image} download={`qr-${qrCode.code}.png`}>Download QR Code</a>
        </section>
      )}
    </main>
  )

}
