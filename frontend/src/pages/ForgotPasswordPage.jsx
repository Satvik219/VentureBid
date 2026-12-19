import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { FormField } from '@/components/FormField';
import { Button } from '@/components/ui/button';
import { AuthLayout } from '@/layouts/AuthLayout';
import { errorMessage, sessionRequest } from '@/services/api';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [codeRequested, setCodeRequested] = useState(false);
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event) {
    event.preventDefault();
    setFailure('');
    setMessage('');
    setBusy(true);
    try {
      if (!codeRequested) {
        const result = await sessionRequest('forgot-password', { email });
        setCodeRequested(true);
        setMessage(result.message);
        return;
      }
      if (password !== confirmPassword) {
        setFailure('Passwords do not match.');
        return;
      }
      const result = await sessionRequest('reset-password', {
        email,
        otp,
        password,
        confirmPassword,
      });
      setComplete(true);
      setMessage(result.message);
    } catch (error) {
      setFailure(errorMessage(error, 'Password reset could not be completed. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <div className="w-full max-w-sm">
        {complete ? (
          <>
            <h1 className="text-3xl font-semibold tracking-tight">Password updated</h1>
            <p role="status" className="mt-3 text-sm text-muted-foreground">
              {message}
            </p>
            <Button asChild className="mt-7 w-full">
              <Link to="/login">
                Sign in <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </Button>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-semibold tracking-tight">Reset your password</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {codeRequested
                ? 'Enter the six-digit code and choose a new password.'
                : 'We’ll email you a one-time code to reset your password.'}
            </p>
            <form className="mt-8 grid gap-4" onSubmit={submit}>
              <FormField id="reset-email" label="Email address">
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  className="field"
                  required
                  disabled={codeRequested || busy}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </FormField>
              {codeRequested && (
                <>
                  {message && (
                    <p role="status" className="text-sm text-muted-foreground">
                      {message}
                    </p>
                  )}
                  <FormField id="reset-otp" label="Email code">
                    <input
                      id="reset-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      className="field tracking-[0.25em]"
                      required
                      value={otp}
                      onChange={(event) =>
                        setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                    />
                  </FormField>
                  <FormField id="new-password" label="New password">
                    <input
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      className="field"
                      minLength={12}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </FormField>
                  <FormField id="confirm-password" label="Confirm new password">
                    <input
                      id="confirm-password"
                      type="password"
                      autoComplete="new-password"
                      className="field"
                      minLength={12}
                      required
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                  </FormField>
                </>
              )}
              {failure && (
                <p role="alert" className="field-error">
                  {failure}
                </p>
              )}
              <Button type="submit" className="mt-2 w-full" disabled={busy}>
                {busy ? 'Please wait…' : codeRequested ? 'Update password' : 'Send reset code'}
                <ArrowRight size={17} aria-hidden="true" />
              </Button>
              {codeRequested && (
                <button
                  type="button"
                  className="text-sm font-medium text-primary hover:underline"
                  disabled={busy}
                  onClick={() => {
                    setCodeRequested(false);
                    setOtp('');
                    setMessage('');
                    setFailure('');
                  }}
                >
                  Use a different email
                </button>
              )}
            </form>
            <Link
              className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
              to="/login"
            >
              <ArrowLeft size={16} aria-hidden="true" /> Back to sign in
            </Link>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
