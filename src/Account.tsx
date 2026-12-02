import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { changePassword, getAccount } from "./API"

export default function Account() {
  const account = useQuery({ queryKey: ["account"], queryFn: getAccount })
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [validationError, setValidationError] = useState("")
  const change = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      setCurrentPassword("")
      setNewPassword("")
      setConfirmation("")
    }
  })

  return (
    <main>
      <h1>Account</h1>
      {account.isPending ? <p>Loading...</p> : account.isError ? (
        <>
          <p className="inline-error" role="alert">{account.error.message}</p>
          <button className="solid-btn" onClick={() => account.refetch()}>Retry</button>
        </>
      ) : (
        <form onSubmit={(event) => {
          event.preventDefault()
          if (change.isPending) return
          change.reset()
          if (newPassword !== confirmation) {
            setValidationError("New passwords do not match")
            return
          }
          setValidationError("")
          change.mutate({ currentPassword, newPassword })
        }}>
          <label>
            Username
            <input name="username" autoComplete="username" value={account.data.username} readOnly />
          </label>
          <h2 className="subheading">Change password</h2>
          <label>
            Current password
            <input type="password" name="currentPassword" autoComplete="current-password" required
              value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} disabled={change.isPending} />
          </label>
          <label>
            New password
            <input type="password" name="newPassword" autoComplete="new-password" required
              value={newPassword} onChange={event => setNewPassword(event.target.value)} disabled={change.isPending} />
          </label>
          <label>
            Confirm new password
            <input type="password" name="confirmation" autoComplete="new-password" required
              value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={change.isPending} />
          </label>
          {(validationError || change.error) && <p className="inline-error" role="alert">{validationError || change.error?.message}</p>}
          {change.isSuccess && <p role="status">Password changed successfully.</p>}
          <button className="solid-btn" disabled={change.isPending}>
            {change.isPending ? "Please wait..." : "Change password"}
          </button>
        </form>
      )}
    </main>
  )
}
