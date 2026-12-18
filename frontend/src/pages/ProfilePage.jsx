// Profile form OAuth aur password users ke liye common hai. Bearer requests
// server par own user tak scoped hain; failed save par form edits preserve rehte hain.
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Camera, LogOut, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { FormField } from '@/components/FormField';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { Brand } from '@/layouts/Brand';
import { errorMessage } from '@/services/api';

const list = (value, separator) =>
  value
    .split(separator)
    .map((part) => part.trim())
    .filter(Boolean);

function formValues(user) {
  return {
    name: user.name,
    headline: user.headline ?? '',
    bio: user.bio ?? '',
    experience: user.experience ?? '',
    skills: user.skills.join(', '),
    interests: user.interests.join(', '),
    portfolioLinks: user.portfolioLinks.join('\n'),
  };
}

export function ProfilePage() {
  const { user, setUser, request, signOut } = useAuth();
  const fileInput = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: formValues(user),
  });

  async function save(fields) {
    try {
      const { user: updated } = await request('/users/me', {
        method: 'PATCH',
        data: {
          ...fields,
          skills: list(fields.skills, ','),
          interests: list(fields.interests, ','),
          portfolioLinks: list(fields.portfolioLinks, /\r?\n/),
        },
      });
      setUser(updated);
      reset(formValues(updated));
      toast.success('Profile saved.');
    } catch (error) {
      toast.error(errorMessage(error, 'Your profile could not be saved.'));
    }
  }

  async function upload(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const data = new FormData();
    data.append('avatar', file);
    setUploading(true);
    try {
      const { user: updated } = await request('/users/me/avatar', { method: 'POST', data });
      setUser(updated);
      toast.success('Profile photo updated.');
    } catch (error) {
      toast.error(errorMessage(error, 'Your photo could not be uploaded.'));
    } finally {
      setUploading(false);
    }
  }

  async function logout() {
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      setSigningOut(false);
      toast.error(errorMessage(error, 'Sign-out could not be completed.'));
    }
  }

  const busy = uploading || isSubmitting || signingOut;

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Brand />
          <Button variant="outline" onClick={logout} disabled={busy}>
            <LogOut size={16} aria-hidden="true" />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-10">
        <h1 className="text-3xl font-semibold tracking-tight">Your profile</h1>
        <div className="mt-6 grid items-start gap-5 md:grid-cols-[16rem_minmax(0,1fr)]">
          <section className="card">
            <div className="mb-4 grid size-20 place-items-center overflow-hidden rounded-full bg-muted">
              {user.avatarUrl ? (
                <img className="size-full object-cover" src={user.avatarUrl} alt="" />
              ) : (
                <UserRound size={32} aria-hidden="true" />
              )}
            </div>
            <p className="break-words font-semibold">{user.name}</p>
            <p className="mb-5 break-all text-sm text-muted-foreground">{user.email}</p>
            <input
              ref={fileInput}
              hidden
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={upload}
              aria-label="Profile photo"
            />
            <Button variant="outline" onClick={() => fileInput.current.click()} disabled={busy}>
              <Camera size={16} aria-hidden="true" />
              {uploading ? 'Uploading…' : 'Change photo'}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">JPEG, PNG or WebP. Up to 5 MB.</p>
          </section>
          <form className="card grid gap-5" onSubmit={handleSubmit(save)} noValidate>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField id="name" label="Full name" error={errors.name?.message}>
                <input
                  id="name"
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
              <FormField id="headline" label="Professional headline">
                <input id="headline" className="field" maxLength={120} {...register('headline')} />
              </FormField>
            </div>
            <FormField id="bio" label="Bio">
              <textarea id="bio" className="field" rows={3} maxLength={2000} {...register('bio')} />
            </FormField>
            <FormField id="experience" label="Experience">
              <textarea
                id="experience"
                className="field"
                rows={3}
                maxLength={2000}
                {...register('experience')}
              />
            </FormField>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField id="skills" label="Skills">
                <input
                  id="skills"
                  className="field"
                  placeholder="Separate with commas"
                  {...register('skills')}
                />
              </FormField>
              <FormField id="interests" label="Areas of interest">
                <input
                  id="interests"
                  className="field"
                  placeholder="Separate with commas"
                  {...register('interests')}
                />
              </FormField>
            </div>
            <FormField id="links" label="Portfolio links">
              <textarea
                id="links"
                className="field"
                rows={3}
                placeholder="One URL per line"
                {...register('portfolioLinks')}
              />
            </FormField>
            <div>
              <Button type="submit" disabled={busy}>
                {isSubmitting ? 'Saving…' : 'Save profile'}
              </Button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
