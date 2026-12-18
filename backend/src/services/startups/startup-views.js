// Public response ko explicit select se limit karte hain. Isse owner IDs,
// storage keys aur draft-only fields galti se directory response me nahi aate.
export const imageSelect = {
  id: true,
  kind: true,
  position: true,
  publicId: true,
};

const images = {
  orderBy: [{ kind: 'asc' }, { position: 'asc' }],
  select: imageSelect,
};

export const cardSelect = {
  id: true,
  name: true,
  tagline: true,
  industry: true,
  stage: true,
  publishedAt: true,
  isDemo: true,
  images: { ...images, where: { kind: { in: ['LOGO', 'COVER'] } } },
};

export const detailSelect = {
  ...cardSelect,
  images,
  problem: true,
  solution: true,
  description: true,
  businessModel: true,
  targetCustomers: true,
  techStack: true,
  founderInfo: true,
  teamSize: true,
  traction: true,
  revenue: true,
  demoUrl: true,
  websiteUrl: true,
};

export const ownerSelect = { ...detailSelect, status: true, visibility: true, updatedAt: true };

export function startupView({ images, ...startup }, storage) {
  return {
    ...startup,
    images: images.map(({ publicId, ...image }) => ({ ...image, url: storage.url(publicId) })),
  };
}
