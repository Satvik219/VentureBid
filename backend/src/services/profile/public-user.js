// Prisma select me public profile fields hi mangte hain. Is projection se
// API responses me password hash, Google subject aur storage keys nahi jaate.
export const publicUser = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
  headline: true,
  bio: true,
  skills: true,
  experience: true,
  interests: true,
  portfolioLinks: true,
  createdAt: true,
  updatedAt: true,
};
