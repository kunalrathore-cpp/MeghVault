import { AdminAccessGate } from "@/components/admin/AdminAccessGate";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
export default function Admin() {
  return (
    <AdminAccessGate>
      <AdminDashboard />
    </AdminAccessGate>
  );
}
