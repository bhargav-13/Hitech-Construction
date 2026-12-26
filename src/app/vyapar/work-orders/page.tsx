import { PrivateOnly } from "@/components/vyapar/PrivateOnly";
import { WorkOrderList } from "@/components/procurement/WorkOrderList";

/** Private books → Work Orders: the same orders, with the private bills against them. */
export default function PrivateWorkOrdersPage() {
  return <PrivateOnly><WorkOrderList priv /></PrivateOnly>;
}
