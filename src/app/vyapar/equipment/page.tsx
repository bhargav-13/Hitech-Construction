import { PrivateOnly } from "@/components/vyapar/PrivateOnly";
import { PrivateEquipment } from "@/components/vyapar/PrivateEquipment";

export default function PrivateEquipmentPage() {
  return <PrivateOnly><PrivateEquipment /></PrivateOnly>;
}
