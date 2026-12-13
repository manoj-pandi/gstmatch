// A red box for an error about the whole form, such as "Wrong email or password".
// role="alert" makes screen readers read it out as soon as it appears.
export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-[10px] border border-bad-line bg-bad-bg px-3.5 py-2.5 text-sm text-bad">
      {message}
    </p>
  );
}
