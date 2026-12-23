import { flash } from "./toast";

// The API answered 401 on an app page: the login has expired. Go to the login
// page (a full load, so nothing from the old session stays in memory) and say why.
export const goToLoginAfterSessionEnd = () => {
  flash("info", "Your session ended. Please log in again");
  const next = window.location.pathname + window.location.search;
  window.location.replace(`/login?next=${encodeURIComponent(next)}`);
};
