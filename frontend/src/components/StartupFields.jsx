import { FormField } from '@/components/FormField';
import { startupFieldGroups } from '@/lib/startup-form';

export function StartupFields({ register, errors }) {
  return startupFieldGroups.map(([title, fields]) => (
    <fieldset className="card" key={title}>
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(([name, label, limits, type = 'text']) => {
          const options = typeof limits === 'object' ? limits : null;
          const id = `startup-${name}`;
          const error = errors[name]?.message;
          const props = {
            id,
            className: 'field',
            'aria-invalid': Boolean(error),
            'aria-describedby': error ? `${id}-error` : undefined,
          };
          const rules =
            name === 'name'
              ? {
                  required: 'Enter a startup name.',
                  minLength: { value: 2, message: 'Use at least two characters.' },
                }
              : {};
          return (
            <FormField key={name} id={id} label={label} error={error}>
              {options ? (
                <select {...props} {...register(name)}>
                  {name !== 'visibility' && <option value="">Choose {label.toLowerCase()}</option>}
                  {Object.entries(options).map(([value, title]) => (
                    <option key={value} value={value}>
                      {title}
                    </option>
                  ))}
                </select>
              ) : type === 'textarea' ? (
                <textarea {...props} rows={3} maxLength={limits} {...register(name)} />
              ) : (
                <input
                  {...props}
                  type={type}
                  maxLength={type === 'number' ? undefined : limits}
                  min={type === 'number' ? 1 : undefined}
                  max={type === 'number' ? limits : undefined}
                  {...register(name, rules)}
                />
              )}
            </FormField>
          );
        })}
      </div>
      {title === 'Startup information' && (
        <p className="mt-3 text-sm text-muted-foreground">
          Drafts stay private. Choose Public when you’re ready to publish.
        </p>
      )}
    </fieldset>
  ));
}
