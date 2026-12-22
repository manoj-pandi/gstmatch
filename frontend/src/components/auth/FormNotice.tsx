// A green box for good news about the whole form, such as "Password changed".
// role="status" lets screen readers read it out without interrupting.
export const FormNotice = ({ message }: { message?: string }) => {
  if (!message) return null;
  return (
    <p role="status" className="rounded-[10px] border border-ok-line bg-ok-bg px-3.5 py-2.5 text-sm text-ok">
      {message}
    </p>
  );
};
