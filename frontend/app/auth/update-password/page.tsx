"use client";

import { CheckCircle2, Eye, EyeOff, Loader2, LockKeyhole } from "lucide-react";
import { FormEvent, useState } from "react";

import { createClient } from "../../../utils/supabase/client";

export default function UpdatePasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [isComplete, setIsComplete] = useState(false);

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsLoading(true);
    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message);
      setIsLoading(false);
      return;
    }
    setIsComplete(true);
    setIsLoading(false);
  }

  return (
    <main className="authShell">
      <section className="authSingleLayout">
        <div className="authCard">
          <div className="authCardHeader">
            <h2>{isComplete ? "Password updated" : "Choose a new password"}</h2>
            <p>{isComplete ? "Your account is ready. You can return to the workspace." : "Use at least 8 characters and avoid reusing an old password."}</p>
          </div>

          {error ? <div className="authError" role="alert"><strong>Could not update password</strong><span>{error}</span></div> : null}

          {isComplete ? (
            <>
              <div className="authSuccess" role="status"><CheckCircle2 size={18} /><div><strong>Update complete</strong><span>Your new password is active.</span></div></div>
              <a className="authSubmitButton" href="/">Continue to workspace</a>
            </>
          ) : (
            <form className="authForm" onSubmit={updatePassword}>
              <label className="authField">
                <span>New password</span>
                <div className="authInputShell">
                  <LockKeyhole aria-hidden="true" size={18} />
                  <input autoComplete="new-password" minLength={8} onChange={(event) => setPassword(event.target.value)} required type={showPassword ? "text" : "password"} value={password} />
                  <button aria-label={showPassword ? "Hide password" : "Show password"} className="authPasswordToggle" onClick={() => setShowPassword((current) => !current)} type="button">
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              <label className="authField">
                <span>Confirm new password</span>
                <div className="authInputShell">
                  <LockKeyhole aria-hidden="true" size={18} />
                  <input autoComplete="new-password" minLength={8} onChange={(event) => setConfirmPassword(event.target.value)} required type={showPassword ? "text" : "password"} value={confirmPassword} />
                </div>
              </label>
              <button className="authSubmitButton" disabled={isLoading} type="submit">
                {isLoading ? <Loader2 className="spin" size={18} /> : null}
                {isLoading ? "Updating..." : "Update password"}
              </button>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
