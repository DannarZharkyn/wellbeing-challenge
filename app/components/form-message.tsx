import { Icon } from '../ui';

/** A problem with the whole form, such as a rejected sign-in. */
export function FormAlert({ children }: { children: React.ReactNode }) {
  return (
    <div className="form-alert" role="alert">
      <Icon name="alert" size={18} />
      <p>{children}</p>
    </div>
  );
}

/** A problem with one field. Point the field's aria-describedby at the same id. */
export function FieldError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p className="field-error" id={id}>
      <Icon name="alert" size={14} />
      {children}
    </p>
  );
}
