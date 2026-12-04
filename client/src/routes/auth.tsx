import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AuthPage } from "@/components/auth/AuthPage";
import { getSession, safeReturnTo } from "@/lib/auth/session";
export default function AuthRoute() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const returnTo = safeReturnTo(params.get("returnTo"));
  useEffect(() => {
    const controller = new AbortController();
    void getSession(controller.signal)
      .then((session) => {
        if (session && !controller.signal.aborted)
          void navigate(returnTo, { replace: true });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [navigate, returnTo]);
  return <AuthPage returnTo={returnTo} />;
}
