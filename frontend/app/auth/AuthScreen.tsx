"use client";

import {
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  LockKeyhole,
  Mail,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { FormEvent, useState } from "react";

import { createClient } from "../../utils/supabase/client";

type AuthMode = "login" | "signup";

export function AuthScreen({ mode }: { mode: AuthMode }) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isResetMode, setIsResetMode] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState("");
  const isSignup = mode === "signup";
  const strength = passwordStrength(password);

  async function signInWithGoogle() {
    setError("");
    setMessage("");
    if (isSignup && !termsAccepted) {
      setError("Accept the Terms of Use and Privacy Policy before creating an account.");
      return;
    }
    setIsLoading(true);

    const supabase = createClient();
    const origin = window.location.origin;
    const next = new URLSearchParams(window.location.search).get("next") ?? "/";
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });

    if (oauthError) {
      setError(oauthError.message);
      setIsLoading(false);
    }
  }

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedUsername = username.trim();
    if (isSignup && normalizedUsername.length < 2) {
      setError("Enter a username with at least 2 characters.");
      return;
    }
    if (!normalizedEmail) {
      setError("Enter your email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }
    if (isSignup && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (isSignup && !termsAccepted) {
      setError("Accept the Terms of Use and Privacy Policy before creating an account.");
      return;
    }

    setIsLoading(true);
    const supabase = createClient();
    const next = new URLSearchParams(window.location.search).get("next") ?? "/";

    if (isSignup) {
      const { data, error: signupError } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: { username: normalizedUsername },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        },
      });

      if (signupError) {
        setError(signupError.message);
        setIsLoading(false);
        return;
      }
      if (data.session) {
        window.location.assign(next);
        return;
      }
      setVerificationEmail(normalizedEmail);
      setIsLoading(false);
      return;
    }

    const { error: signinError } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (signinError) {
      setError(signinError.message);
      setIsLoading(false);
      return;
    }
    window.location.assign(next);
  }

  async function requestPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError("Enter the email address connected to your account.");
      return;
    }

    setIsLoading(true);
    const supabase = createClient();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/update-password")}`,
    });
    if (resetError) {
      setError(resetError.message);
    } else {
      setMessage("Check your inbox for a secure password reset link.");
    }
    setIsLoading(false);
  }

  return (
    <main className="authShell">
      <section className="authLayout">
        <div className="authProductPanel">
          <div className="brand authBrand">
            <div className="brandMark"><BriefcaseBusiness size={20} /></div>
            <div>
              <strong>Job Application Copilot</strong>
            </div>
          </div>

          <div className="authHeroCopy">
            <h1>Find the roles that fit your profile.</h1>
            <p>
              Profile-first matching surfaces the best opportunities for you. You stay in control and review every
              match before you act.
            </p>
          </div>

          <div className="authWorkflow" aria-label="Resume to human review workflow">
            <AuthStep icon={FileText} label="Resume" />
            <ArrowRight aria-hidden="true" size={18} />
            <AuthStep icon={UserRound} label="Profile" />
            <ArrowRight aria-hidden="true" size={18} />
            <AuthStep icon={Search} label="Matches" />
            <ArrowRight aria-hidden="true" size={18} />
            <AuthStep icon={ShieldCheck} label="Human Review" />
          </div>

          <div className="authFeatureList">
            <AuthFeature icon={UserRound} title="Profile-based discovery" text="We learn from your profile to find roles that truly fit." />
            <AuthFeature icon={Search} title="Explainable matching" text="See why each role matches and what stands out." />
            <AuthFeature icon={ShieldCheck} title="No automatic applications" text="You review and decide, always in control." />
          </div>
        </div>

        <div className="authCard">
          {verificationEmail ? (
            <div className="authVerificationState">
              <div className="authVerificationIcon"><Mail size={26} /></div>
              <p className="eyebrow">One more step</p>
              <h2>Verify your email</h2>
              <p>We sent a confirmation link to <strong>{verificationEmail}</strong>. Open it to activate your workspace.</p>
              <div className="authVerificationSteps">
                <span><CheckCircle2 size={16} /> Check your inbox and spam folder</span>
                <span><CheckCircle2 size={16} /> Open the confirmation link</span>
                <span><CheckCircle2 size={16} /> Return and sign in</span>
              </div>
              <a className="authSubmitButton" href="/login">Return to sign in</a>
              <button className="authBackButton" onClick={() => setVerificationEmail("")} type="button">Use a different email</button>
            </div>
          ) : (
            <>
          <div className="authCardHeader">
            <h2>{isResetMode ? "Reset your password" : isSignup ? "Create your workspace" : "Welcome back"}</h2>
            <p>
              {isResetMode
                ? "Enter your email and we will send you a secure reset link."
                : isSignup
                ? "Use Google to create your secure account and start with a resume upload."
                : "Sign in to continue to your workspace."}
            </p>
          </div>

          {error ? (
            <div className="authError" role="alert">
              <strong>Authentication failed</strong>
              <span>{error}</span>
            </div>
          ) : null}

          {message ? (
            <div className="authSuccess" role="status">
              <CheckCircle2 size={18} />
              <div>
                <strong>Confirm your email</strong>
                <span>{message}</span>
              </div>
            </div>
          ) : null}

          {!isResetMode ? (
            <>
              <button className="googleButton" disabled={isLoading} onClick={signInWithGoogle} type="button">
                {isLoading ? <Loader2 className="spin" size={18} /> : <img alt="" height="20" src="/google-g.svg" width="20" />}
                {isLoading ? "Redirecting..." : isSignup ? "Sign up with Google" : "Continue with Google"}
              </button>

              <div className="authDivider" aria-hidden="true">
                <span>or continue with email</span>
              </div>
            </>
          ) : null}

          <form className="authForm" onSubmit={isResetMode ? requestPasswordReset : submitCredentials}>
            {isSignup ? (
              <label className="authField">
                <span>Username</span>
                <div className="authInputShell">
                  <UserRound aria-hidden="true" size={18} />
                  <input
                    autoComplete="username"
                    disabled={isLoading}
                    maxLength={50}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="Your display name"
                    required
                    type="text"
                    value={username}
                  />
                </div>
              </label>
            ) : null}

            <label className="authField">
              <span>Email address</span>
              <div className="authInputShell">
                <Mail aria-hidden="true" size={18} />
                <input
                  autoComplete="email"
                  disabled={isLoading}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@example.com"
                  required
                  type="email"
                  value={email}
                />
              </div>
            </label>

            {!isResetMode ? (
              <div className="authField">
                <span className="authFieldHeader">
                  <span>Password</span>
                  {!isSignup ? (
                    <button className="authLinkButton" onClick={() => { setError(""); setMessage(""); setIsResetMode(true); }} type="button">
                      Forgot password?
                    </button>
                  ) : null}
                </span>
                <div className="authInputShell">
                  <LockKeyhole aria-hidden="true" size={18} />
                  <input
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    disabled={isLoading}
                    minLength={8}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 8 characters"
                    required
                    type={showPassword ? "text" : "password"}
                    value={password}
                  />
                  <button
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="authPasswordToggle"
                    onClick={() => setShowPassword((current) => !current)}
                    type="button"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {isSignup && password ? (
                  <div className="passwordStrength" aria-live="polite">
                    <div className="passwordStrengthHeader"><span>Password strength</span><strong>{strength.label}</strong></div>
                    <div className="passwordStrengthTrack" aria-label={`Password strength: ${strength.label}`}>
                      {[1, 2, 3, 4].map((level) => <span className={level <= strength.score ? `active strength-${strength.score}` : ""} key={level} />)}
                    </div>
                    <small>Use uppercase, lowercase, a number, and a symbol for a stronger password.</small>
                  </div>
                ) : null}
              </div>
            ) : null}

            {isSignup ? (
              <label className="authField">
                <span>Confirm password</span>
                <div className="authInputShell">
                  <LockKeyhole aria-hidden="true" size={18} />
                  <input
                    autoComplete="new-password"
                    disabled={isLoading}
                    minLength={8}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Repeat your password"
                    required
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                  />
                </div>
              </label>
            ) : null}

            {isSignup ? (
              <label className="termsCheck">
                <input checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} required type="checkbox" />
                <span>I agree to the <strong>Terms of Use</strong> and <strong>Privacy Policy</strong>.</span>
              </label>
            ) : null}

            <button className="authSubmitButton" disabled={isLoading} type="submit">
              {isLoading ? <Loader2 className="spin" size={18} /> : null}
              {isLoading ? "Please wait..." : isResetMode ? "Send reset link" : isSignup ? "Create account" : "Sign in"}
            </button>
          </form>

          {isResetMode ? (
            <button className="authBackButton" onClick={() => { setError(""); setMessage(""); setIsResetMode(false); }} type="button">
              Back to sign in
            </button>
          ) : (
            <p className="authSwitch">
              {isSignup ? "Already have an account?" : "No account?"}{" "}
              <a href={isSignup ? "/login" : "/signup"}>{isSignup ? "Sign in" : "Create account"}</a>
            </p>
          )}

          <div className="authLegal"><span>Privacy</span><span aria-hidden="true">•</span><span>Terms</span></div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

function passwordStrength(password: string): { score: number; label: string } {
  if (!password) return { score: 0, label: "" };
  let score = password.length >= 8 ? 1 : 0;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) && password.length >= 10) score += 1;
  const labels = ["Weak", "Weak", "Fair", "Good", "Strong"];
  return { score: Math.min(score, 4), label: labels[Math.min(score, 4)] };
}

function AuthStep({ icon: Icon, label }: { icon: typeof FileText; label: string }) {
  return (
    <div className="authStep">
      <span><Icon size={21} /></span>
      <strong>{label}</strong>
    </div>
  );
}

function AuthFeature({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof FileText;
  title: string;
  text: string;
}) {
  return (
    <div className="authFeature">
      <Icon size={18} />
      <div>
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
    </div>
  );
}
