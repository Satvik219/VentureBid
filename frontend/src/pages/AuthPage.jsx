// Login aur registration form React Hook Form se input validate karta hai.
// Express final validation karta hai aur API error user ko form par dikhata hai.
import { useCallback, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { FormField } from '@/components/FormField';
import { GoogleSignIn } from '@/components/GoogleSignIn';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { AuthLayout } from '@/layouts/AuthLayout';
import { errorMessage } from '@/services/api';

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export function AuthPage({ signUp = false }) {
  const { signIn } = useAuth();
  const { state } = useLocation();
  const [failure, setFailure] = useState('');
  const [googlePending, setGooglePending] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm();
  const busy = isSubmitting || googlePending;

  async function submit(fields) {
    setFailure('');
    try {
      await signIn(signUp ? 'register' : 'login', fields);
    } catch (error) {
      setFailure(errorMessage(error, 'Please try again. Sign-in is temporarily unavailable.'));
    }
  }

  const googleSignIn = useCallback(
    async (credential) => {
      setFailure('');
      setGooglePending(true);
      try {
        await signIn('google', { credential });
      } catch (error) {
        setFailure(errorMessage(error, 'Google sign-in could not be completed.'));
      } finally {
        setGooglePending(false);
      }
    },
    [signIn],
  );

  return (
    <AuthLayout>
      <div className="w-full max-w-sm">
        <h1 className="text-3xl font-semibold tracking-tight">
          {signUp ? 'Create your account' : 'Sign in to VentureBid'}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {signUp ? 'Already have an account?' : 'New to VentureBid?'}{' '}
          <Link className="text-link" to={signUp ? '/login' : '/register'} state={state}>
            {signUp ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
        <form className="mt-8 grid gap-4" onSubmit={handleSubmit(submit)} noValidate>
          {signUp && (
            <FormField id="name" label="Full name" error={errors.name?.message}>
              <input
                id="name"
                autoComplete="name"
                className="field"
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? 'name-error' : undefined}
                {...register('name', {
                  required: 'Enter your name.',
                  minLength: { value: 2, message: 'Use at least two characters.' },
                  maxLength: 80,
                })}
              />
            </FormField>
          )}
          <FormField id="email" label="Email address" error={errors.email?.message}>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className="field"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'email-error' : undefined}
              {...register('email', {
                required: 'Enter your email address.',
                pattern: {
                  value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                  message: 'Enter a valid email address.',
                },
              })}
            />
          </FormField>
          <FormField id="password" label="Password" error={errors.password?.message}>
            <span className="relative block">
              <input
                id="password"
                type={passwordVisible ? 'text' : 'password'}
                autoComplete={signUp ? 'new-password' : 'current-password'}
                className="field pr-12"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password', {
                  required: 'Enter your password.',
                  ...(signUp && {
                    minLength: { value: 12, message: 'Use at least 12 characters.' },
                  }),
                  validate: (value) =>
                    new TextEncoder().encode(value).length <= 72 || 'Use 72 UTF-8 bytes or fewer.',
                })}
              />
              <button
                type="button"
                aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                onClick={() => setPasswordVisible((visible) => !visible)}
                className="absolute right-1 top-1 grid size-10 place-items-center rounded-lg border border-violet-200 bg-white text-muted-foreground hover:bg-violet-50"
              >
                <span className="sr-only">
                  {passwordVisible ? 'Hide password' : 'Show password'}
                </span>
                {passwordVisible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </FormField>
          {!signUp && (
            <Link
              className="text-right text-sm font-semibold text-primary hover:underline"
              to="/forgot-password"
            >
              Forgot password?
            </Link>
          )}
          {failure && (
            <p role="alert" className="field-error">
              {failure}
            </p>
          )}
          <Button type="submit" className="mt-2 w-full" disabled={busy}>
            {isSubmitting ? 'Please wait…' : signUp ? 'Create account' : 'Sign in'}
            <ArrowRight size={17} aria-hidden="true" />
          </Button>
        </form>
        {googleClientId && (
          <div className="mt-6 border-t border-border pt-6">
            <p className="mb-4 text-center text-xs font-medium text-muted-foreground">
              or continue with
            </p>
            <GoogleSignIn clientId={googleClientId} onCredential={googleSignIn} busy={busy} />
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
