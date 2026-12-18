export const rupeesToPaise = (rupees) => {
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(rupees.trim());
  if (!match) throw new Error('Enter rupees with up to two decimal places.');
  return (BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0')).toString();
};
