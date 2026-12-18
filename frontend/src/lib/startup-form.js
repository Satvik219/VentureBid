import {
  startupIndustries,
  startupStages,
  startupVisibility,
} from '../../../shared/startup-options.js';

export const startupFieldGroups = [
  [
    'Startup information',
    [
      ['name', 'Startup name', 100],
      ['tagline', 'Tagline', 160],
      ['industry', 'Industry', startupIndustries],
      ['stage', 'Startup stage', startupStages],
      ['teamSize', 'Team size', 100_000, 'number'],
      ['visibility', 'Listing visibility', startupVisibility],
    ],
  ],
  [
    'Product and business',
    [
      ['problem', 'Problem statement', 2000, 'textarea'],
      ['solution', 'Proposed solution', 2000, 'textarea'],
      ['description', 'Product description', 2400, 'textarea'],
      ['businessModel', 'Business model', 1400, 'textarea'],
      ['targetCustomers', 'Target customers', 1400, 'textarea'],
      ['techStack', 'Technology stack (comma-separated)', 1000],
      ['demoUrl', 'Product demo URL', 500, 'url'],
      ['websiteUrl', 'Public website or GitHub URL', 500, 'url'],
    ],
  ],
  [
    'Founder and traction',
    [
      ['founderInfo', 'Founder information', 1200, 'textarea'],
      ['traction', 'Reported traction', 1400, 'textarea'],
      ['revenue', 'Reported revenue (optional)', 500, 'textarea'],
    ],
  ],
];

export const startupFieldNames = new Set(
  startupFieldGroups.flatMap(([, fields]) => fields.map(([name]) => name)),
);

export function initialFields(startup = {}) {
  const fields = {};
  for (const name of startupFieldNames) fields[name] = startup[name] ?? '';
  fields.visibility = startup.visibility ?? 'PRIVATE';
  fields.techStack = (startup.techStack ?? []).join(', ');
  return fields;
}

export function formPayload(values) {
  return {
    ...values,
    industry: values.industry || null,
    stage: values.stage || null,
    teamSize: values.teamSize ? Number(values.teamSize) : null,
    techStack: values.techStack
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  };
}
