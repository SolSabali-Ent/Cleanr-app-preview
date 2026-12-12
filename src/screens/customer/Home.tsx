import { RescheduleActionsHome } from "@/components/relationship/RescheduleActionsHome";
import { CustomerHome } from "../../shell/screens/CustomerHome";
import { RelationshipMessagesHomeCard } from "../../components/relationships/RelationshipMessagesHomeCard";

export function Home() {
  return (
    <>
      <RescheduleActionsHome audience="customer" />
      <CustomerHome />
      <RelationshipMessagesHomeCard variant="customer" />
    </>
  );
}
