import { Gavel, Handshake, TrendingUp } from 'lucide-react';

export const opportunityTypes = [
  {
    id: 'funding',
    title: 'Funding opportunities',
    label: 'funding',
    icon: TrendingUp,
    surface: 'bg-accent-blue',
    summary: 'Compare the amount investors offer and the equity they ask for.',
    explanation:
      'A founder will describe what they want to fund. Investors can propose an amount and an equity percentage, and the founder can review the terms side by side.',
  },
  {
    id: 'partnerships',
    title: 'Partnership opportunities',
    label: 'partner matching',
    icon: Handshake,
    surface: 'bg-accent-rose',
    summary: 'Find co-founders and business partners with complementary skills.',
    explanation:
      'Founders will describe the skills or experience they need. Prospective partners can explain how they would contribute and propose working terms.',
  },
  {
    id: 'acquisitions',
    title: 'Acquisition opportunities',
    label: 'bidding',
    icon: Gavel,
    surface: 'bg-muted',
    summary: 'Make offers for software projects and startup assets.',
    explanation:
      'Sellers will list eligible projects or assets for simulated auctions. Buyers can bid and review an auction’s outcome in the marketplace.',
  },
];
