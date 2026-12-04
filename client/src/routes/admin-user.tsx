import { useParams } from "react-router-dom";
import { AdminAccessGate } from "@/components/admin/AdminAccessGate";
import { AdminUserDetailRoute } from "@/components/admin/AdminUserDetailRoute";
export default function AdminUser() {
  const { id } = useParams();
  if (!id || !/^[a-f\d]{24}$/i.test(id))
    return <p role="alert">User not found.</p>;
  return (
    <AdminAccessGate>
      <AdminUserDetailRoute userId={id} />
    </AdminAccessGate>
  );
}
