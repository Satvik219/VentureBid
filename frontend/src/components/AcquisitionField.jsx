// Form label aur field association acquisition forms me consistent rakhta hai.
export function AcquisitionField({ label, children, wide }) {
  return (
    <label className={wide ? 'sm:col-span-2' : undefined}>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
